import os
import unittest

import merge_plan as mp


def track(i, kind, source, start, path=None):
    return {"id": str(i), "kind": kind, "source": source, "startedAt": start,
            "path": path or "/out/room/%s.ogg" % i, "durationMs": 60000}


class MergePlanTests(unittest.TestCase):
    def test_host_path_maps_and_refuses_escapes(self):
        self.assertEqual(mp.host_path("/out/r/a.ogg", "/out", "/var/raw"), os.path.normpath("/var/raw/r/a.ogg"))
        with self.assertRaises(ValueError):
            mp.host_path("/etc/passwd", "/out", "/var/raw")
        with self.assertRaises(ValueError):
            mp.host_path("/out/../../etc/passwd", "/out", "/var/raw")

    def test_offsets_are_relative_to_the_earliest_start(self):
        ts = [track(1, "audio", "microphone", "2026-12-01T10:00:00+00:00"),
              track(2, "audio", "microphone", "2026-12-01T10:00:07.250+00:00"),
              track(3, "audio", "microphone", None)]
        self.assertEqual(mp.offsets_ms(ts), [0, 7250, 0])

    def test_audio_mix_delays_each_voice_and_limits_the_sum(self):
        cmd = mp.audio_mix_command(["a.ogg", "b.ogg"], [0, 7250], "out.m4a")
        graph = cmd[cmd.index("-filter_complex") + 1]
        self.assertIn("adelay=7250|7250[a1]", graph)
        self.assertIn("amix=inputs=2", graph)
        self.assertIn("normalize=0", graph)
        self.assertIn("alimiter", graph)
        self.assertEqual(cmd[-1], "out.m4a")
        self.assertIn("aac", cmd)

    def test_single_voice_needs_no_mixer(self):
        graph = (lambda c: c[c.index("-filter_complex") + 1])(mp.audio_mix_command(["a.ogg"], [0], "o.m4a"))
        self.assertNotIn("amix", graph)

    def test_no_audio_is_an_error(self):
        with self.assertRaises(ValueError):
            mp.audio_mix_command([], [], "o.m4a")

    def test_screen_h264_is_copied_into_mp4_and_vp8_goes_to_webm_with_opus(self):
        cmd, out = mp.screen_command("v.mp4", "h264", "audio.m4a", 12.5, 30.0, "/x/screen-01")
        self.assertTrue(out.endswith(".mp4"))
        self.assertEqual(cmd[cmd.index("-c:v") + 1], "copy")
        self.assertEqual(cmd[cmd.index("-c:a") + 1], "copy")
        cmd, out = mp.screen_command("v.webm", "vp8", "audio.m4a", 0, 30.0, "/x/screen-02")
        self.assertTrue(out.endswith(".webm"))
        self.assertEqual(cmd[cmd.index("-c:v") + 1], "copy")
        self.assertEqual(cmd[cmd.index("-c:a") + 1], "libopus")

    def test_plan_records_screens_only_in_voice_screen_mode(self):
        job = {"id": "R1", "roomName": "dar-abc", "mode": "voice",
               "tracks": [track(1, "audio", "microphone", "2026-12-01T10:00:00+00:00"),
                          track(2, "video", "screen_share", "2026-12-01T10:01:00+00:00", "/out/room/2.mp4")]}
        voice = mp.build_plan(job, "/out", "/raw", "/final")
        self.assertEqual(voice["screens"], [])
        job["mode"] = "voice_screen"
        both = mp.build_plan(job, "/out", "/raw", "/final")
        self.assertEqual(len(both["screens"]), 1)
        self.assertEqual(both["screens"][0]["offsetMs"], 60000)
        self.assertTrue(both["audioOutput"].endswith(os.path.join("dar-abc", "R1", "audio.m4a")))

    def test_plan_sanitizes_names_in_output_paths(self):
        job = {"id": "../x", "roomName": "a/b", "mode": "voice", "tracks": [track(1, "audio", "microphone", None)]}
        out = mp.build_plan(job, "/out", "/raw", "/final")["outDir"]
        self.assertTrue(mp.inside(out, "/final"))

    def test_expected_duration_spans_first_start_to_last_end(self):
        ts = [track(1, "audio", "microphone", "2026-12-01T10:00:00+00:00"),
              track(2, "audio", "microphone", "2026-12-01T10:30:00+00:00")]
        self.assertEqual(mp.expected_seconds(ts), 1860.0)


if __name__ == "__main__":
    unittest.main()
