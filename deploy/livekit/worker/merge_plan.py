"""Pure planning for the post-meeting merge: which ffmpeg commands turn raw track files into
the final audio file and screen videos. No I/O here, so it is unit-tested without ffmpeg."""
from datetime import datetime, timezone
import os
import re

SAFE = re.compile(r"[^A-Za-z0-9_.-]")


def parse_time(value):
    """ISO time from the API (with offset) to an aware datetime; None stays None."""
    if not value:
        return None
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)


def host_path(egress_path, egress_root, raw_dir):
    """Maps a path as Egress wrote it (/out/...) to the same file on this host. Raises when it escapes the raw directory."""
    root = egress_root.rstrip("/") + "/"
    if not egress_path.startswith(root):
        raise ValueError("path outside the egress root: " + egress_path)
    full = os.path.normpath(os.path.join(raw_dir, egress_path[len(root):]))
    base = os.path.normpath(raw_dir)
    if full != base and not full.startswith(base + os.sep):
        raise ValueError("path escapes the raw directory: " + egress_path)
    return full


def inside(path, base):
    base = os.path.normpath(base)
    full = os.path.normpath(path)
    return full.startswith(base + os.sep)


def offsets_ms(tracks):
    """Start offset of each track from the earliest start, in milliseconds. Tracks without a start time begin at 0."""
    starts = [parse_time(t.get("startedAt")) for t in tracks]
    known = [s for s in starts if s]
    origin = min(known) if known else None
    result = []
    for s in starts:
        result.append(0 if (s is None or origin is None) else max(0, int((s - origin).total_seconds() * 1000)))
    return result


def audio_mix_command(inputs, delays_ms, output, bitrate="96k"):
    """One ffmpeg command mixing every voice into one stereo AAC file, each placed at its real start time."""
    if not inputs:
        raise ValueError("no audio tracks to mix")
    cmd = ["ffmpeg", "-hide_banner", "-nostdin", "-y", "-loglevel", "error"]
    for path in inputs:
        cmd += ["-i", path]
    chains = []
    for i, delay in enumerate(delays_ms):
        chains.append("[%d:a]aresample=48000,aformat=channel_layouts=stereo,adelay=%d|%d[a%d]" % (i, delay, delay, i))
    labels = "".join("[a%d]" % i for i in range(len(inputs)))
    if len(inputs) == 1:
        chains.append("%salimiter=limit=0.95[out]" % labels)
    else:
        chains.append("%samix=inputs=%d:duration=longest:normalize=0:dropout_transition=0,alimiter=limit=0.95[out]" % (labels, len(inputs)))
    cmd += ["-filter_complex", ";".join(chains), "-map", "[out]", "-c:a", "aac", "-b:a", bitrate, "-movflags", "+faststart", output]
    return cmd


def screen_command(video_path, video_codec, audio_path, offset_s, duration_s, output_base):
    """Screen video copied as it is, with the matching slice of the mixed audio. H.264 goes to mp4 (audio copied);
    VP8/VP9 go to webm (audio re-encoded to Opus, the only audio webm accepts). Returns (command, output path)."""
    webm = video_codec in ("vp8", "vp9", "av1")
    output = output_base + (".webm" if webm else ".mp4")
    cmd = ["ffmpeg", "-hide_banner", "-nostdin", "-y", "-loglevel", "error", "-i", video_path,
           "-ss", "%.3f" % max(0.0, offset_s), "-t", "%.3f" % max(0.1, duration_s), "-i", audio_path,
           "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy"]
    cmd += ["-c:a", "libopus", "-b:a", "96k"] if webm else ["-c:a", "copy", "-movflags", "+faststart"]
    cmd += ["-shortest", output]
    return cmd, output


def build_plan(job, egress_root, raw_dir, final_dir):
    """The whole plan for one claimed recording: audio inputs/delays/output, and the screen tracks to cut."""
    tracks = [t for t in job["tracks"] if t.get("path")]
    delays = offsets_ms(tracks)
    origin_tracks = list(zip(tracks, delays))
    audio = [(t, d) for t, d in origin_tracks if t["kind"] == "audio"]
    video = [(t, d) for t, d in origin_tracks if t["kind"] == "video" and job["mode"] == "voice_screen"]
    out_dir = os.path.join(final_dir, SAFE.sub("_", job["roomName"]), SAFE.sub("_", job["id"]))
    return {
        "outDir": out_dir,
        "audioInputs": [host_path(t["path"], egress_root, raw_dir) for t, _ in audio],
        "audioDelays": [d for _, d in audio],
        "audioOutput": os.path.join(out_dir, "audio.m4a"),
        "screens": [{"track": t, "offsetMs": d, "input": host_path(t["path"], egress_root, raw_dir)} for t, d in video],
    }


def expected_seconds(tracks):
    """How long the meeting's recording should be: from the first start to the last end, from the reported durations."""
    delays = offsets_ms(tracks)
    ends = [d + int(t.get("durationMs") or 0) for t, d in zip(tracks, delays)]
    return max(ends) / 1000.0 if ends else 0.0
