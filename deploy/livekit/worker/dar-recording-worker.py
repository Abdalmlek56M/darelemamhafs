#!/usr/bin/env python3
"""Dar post-meeting recording worker. One pass per run (a systemd timer starts it every few minutes):
  1. merge   - claim a finished meeting, mix its voices with ffmpeg (video is copied, never re-encoded), report the files
  2. offload - copy merged files to external storage with rclone, verify the size, optionally drop the local copy
  3. purge   - delete files of recordings that were deleted or expired
  4. raw     - delete raw per-track files older than KEEP_RAW_DAYS once the merged files exist
Runs at lowest CPU/IO priority so it never competes with a live class. Secrets come from the environment file only."""
import hashlib
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import merge_plan as plan  # noqa: E402

API = os.environ.get("DAR_API_BASE", "http://127.0.0.1:5081").rstrip("/")
TOKEN = os.environ.get("DAR_SERVICE_TOKEN", "")
EGRESS_ROOT = os.environ.get("EGRESS_ROOT", "/out")
RAW_DIR = os.environ.get("RECORDINGS_RAW_DIR", "/var/lib/dar-recordings/raw")
FINAL_DIR = os.environ.get("RECORDINGS_FINAL_DIR", "/var/lib/dar-recordings/final")
KEEP_RAW_DAYS = int(os.environ.get("KEEP_RAW_DAYS", "30"))
OFFLOAD_REMOTE = os.environ.get("OFFLOAD_REMOTE", "").rstrip("/")  # e.g. dar-archive:recordings  (empty = off)
OFFLOAD_REMOVE_LOCAL = os.environ.get("OFFLOAD_REMOVE_LOCAL", "0") == "1"
OFFLOAD_MIN_AGE_MIN = int(os.environ.get("OFFLOAD_MIN_AGE_MIN", "30"))
MIN_FREE_GB = int(os.environ.get("MIN_FREE_GB", "5"))
LOWPRI = ["nice", "-n", "19", "ionice", "-c3"]


def call(method, path, body=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(API + path, data=data, method=method)
    req.add_header("X-Dar-Service-Token", TOKEN)
    if data is not None:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            raw = resp.read()
            return resp.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as err:
        return err.code, None


def run(cmd, timeout=3 * 3600):
    return subprocess.run(LOWPRI + cmd, capture_output=True, text=True, timeout=timeout)


def probe(path, *fields):
    out = run(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_name,codec_type",
               "-of", "json", path], timeout=120)
    if out.returncode != 0:
        raise RuntimeError("ffprobe failed for %s: %s" % (os.path.basename(path), out.stderr.strip()[:200]))
    return json.loads(out.stdout)


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def free_gb(path):
    st = os.statvfs(path)
    return st.f_bavail * st.f_frsize / (1 << 30)


def merge_one():
    status, job = call("POST", "/internal/meet/recordings/claim")
    if status == 204 or job is None:
        return False
    rid = job["id"]
    try:
        os.makedirs(FINAL_DIR, exist_ok=True)
        if free_gb(FINAL_DIR) < MIN_FREE_GB:
            raise RuntimeError("free disk space below %d GB; merge postponed" % MIN_FREE_GB)
        p = plan.build_plan(job, EGRESS_ROOT, RAW_DIR, FINAL_DIR)
        if not p["audioInputs"]:
            raise RuntimeError("no audio tracks")
        for src in p["audioInputs"] + [s["input"] for s in p["screens"]]:
            if not os.path.isfile(src):
                raise RuntimeError("raw file missing: " + os.path.basename(src))
        os.makedirs(p["outDir"], exist_ok=True)

        done = run(plan.audio_mix_command(p["audioInputs"], p["audioDelays"], p["audioOutput"]))
        if done.returncode != 0:
            raise RuntimeError("ffmpeg audio mix failed: " + done.stderr.strip()[-300:])
        audio_s = float(probe(p["audioOutput"])["format"]["duration"])
        expected = plan.expected_seconds([t for t in job["tracks"] if t.get("path")])
        files = [{"kind": "audio", "label": "الصوت المدمج", "localPath": p["audioOutput"],
                  "sizeBytes": os.path.getsize(p["audioOutput"]), "durationSeconds": int(audio_s),
                  "sha256": sha256(p["audioOutput"])}]
        if expected and audio_s < expected * 0.97:
            print("WARNING recording %s: merged audio %.0fs is shorter than expected %.0fs" % (rid, audio_s, expected), file=sys.stderr)

        for n, screen in enumerate(p["screens"], start=1):
            info = probe(screen["input"])
            codec = next((s["codec_name"] for s in info["streams"] if s["codec_type"] == "video"), "h264")
            seconds = float(info["format"]["duration"])
            cmd, out = plan.screen_command(screen["input"], codec, p["audioOutput"], screen["offsetMs"] / 1000.0,
                                           seconds, os.path.join(p["outDir"], "screen-%02d" % n))
            done = run(cmd)
            if done.returncode != 0:
                raise RuntimeError("ffmpeg screen cut failed: " + done.stderr.strip()[-300:])
            files.append({"kind": "screen", "label": "مشاركة الشاشة %d" % n, "localPath": out,
                          "sizeBytes": os.path.getsize(out), "durationSeconds": int(seconds), "sha256": sha256(out)})
        code, _ = call("POST", "/internal/meet/recordings/%s/merged" % rid, {"files": files})
        print("merged %s -> %d file(s), api=%s" % (rid, len(files), code))
    except Exception as err:  # noqa: BLE001 - every failure is reported to the API, which retries up to its limit
        call("POST", "/internal/meet/recordings/%s/failed" % rid, {"error": str(err)[:480]})
        print("merge failed %s: %s" % (rid, err), file=sys.stderr)
    return True


def offload():
    if not OFFLOAD_REMOTE:
        return
    status, data = call("GET", "/internal/meet/recordings/to-offload?minAgeMinutes=%d" % OFFLOAD_MIN_AGE_MIN)
    for item in (data or {}).get("files", []):
        src = item["path"]
        if not plan.inside(src, FINAL_DIR) or not os.path.isfile(src):
            continue
        rel = os.path.relpath(src, FINAL_DIR).replace(os.sep, "/")
        dst = "%s/%s" % (OFFLOAD_REMOTE, rel)
        copied = run(["rclone", "copyto", src, dst, "--checksum", "--transfers", "1", "--bwlimit", "8M"])
        if copied.returncode != 0:
            print("offload failed %s: %s" % (rel, copied.stderr.strip()[-200:]), file=sys.stderr)
            continue
        listing = run(["rclone", "lsjson", dst])
        try:
            remote_size = json.loads(listing.stdout)[0]["Size"]
        except (ValueError, IndexError, KeyError):
            remote_size = -1
        if remote_size != os.path.getsize(src):
            print("offload size mismatch %s" % rel, file=sys.stderr)
            continue
        removed = False
        if OFFLOAD_REMOVE_LOCAL:
            os.remove(src)
            removed = True
        call("POST", "/internal/meet/recordings/files/%s/offloaded" % item["fileId"],
             {"externalUri": dst, "localRemoved": removed})
        print("offloaded", rel)


def purge():
    status, data = call("GET", "/internal/meet/recordings/purge")
    for job in (data or {}).get("jobs", []):
        ok = True
        for path in job["paths"]:
            target = path
            if path.startswith(EGRESS_ROOT.rstrip("/") + "/"):
                target = plan.host_path(path, EGRESS_ROOT, RAW_DIR)
            if not (plan.inside(target, RAW_DIR) or plan.inside(target, FINAL_DIR)):
                print("purge refused for a path outside the recordings directories", file=sys.stderr)
                ok = False
                continue
            try:
                os.remove(target)
            except FileNotFoundError:
                pass
        for uri in job["externalUris"]:
            if OFFLOAD_REMOTE and uri.startswith(OFFLOAD_REMOTE + "/"):
                gone = run(["rclone", "deletefile", uri])
                ok = ok and (gone.returncode == 0 or "not found" in gone.stderr.lower())
            else:
                ok = False
        if ok:
            call("POST", "/internal/meet/recordings/%s/purged" % job["id"])
            print("purged", job["id"], job.get("reason", ""))


def purge_raw():
    status, data = call("GET", "/internal/meet/recordings/raw-purge?keepDays=%d" % KEEP_RAW_DAYS)
    done = []
    for item in (data or {}).get("tracks", []):
        try:
            os.remove(plan.host_path(item["path"], EGRESS_ROOT, RAW_DIR))
        except FileNotFoundError:
            pass
        except ValueError:
            continue
        done.append(item["trackId"])
    if done:
        call("POST", "/internal/meet/recordings/raw-purged", {"trackIds": done})
        print("raw files removed:", len(done))


def main():
    if not TOKEN:
        print("DAR_SERVICE_TOKEN is not set", file=sys.stderr)
        return 2
    for _ in range(5):  # at most five meetings per run; the timer comes back soon
        if not merge_one():
            break
    offload()
    purge()
    purge_raw()
    return 0


if __name__ == "__main__":
    sys.exit(main())
