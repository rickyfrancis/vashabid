"""Run with the Python of the speech tool: `<venv>/bin/python -m unittest scripts/exam-audio/test_loudness.py`. Needs ffmpeg."""

import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from loudness import normalise, speech_end, split_at_silence  # noqa: E402

RATE = 22050


def speechlike(seconds: float, level: float, seed: int = 1) -> np.ndarray:
    """Noise shaped like syllables, with a short silence at both ends."""
    rng = np.random.default_rng(seed)
    t = np.arange(int(RATE * seconds)) / RATE
    envelope = np.clip(np.sin(2 * np.pi * 4 * t), 0, None) ** 2
    sound = (rng.standard_normal(len(t)) * envelope * level).astype(np.float32)
    quiet = np.zeros(int(RATE * 0.3), np.float32)
    return np.concatenate([quiet, sound, quiet])


class Normalise(unittest.TestCase):
    def test_a_short_quiet_clip_comes_to_the_target(self):
        # One pass of loudnorm left this one at -19.3 LUFS, and the one with a click at -33.4.
        with tempfile.TemporaryDirectory() as folder:
            measured = normalise(speechlike(1.2, 0.01), RATE, Path(folder) / "clip.mp3")
        self.assertLessEqual(abs(measured["loudness"] + 18), 0.5, measured)
        self.assertLessEqual(measured["peak"], -1.0, measured)
        self.assertEqual(measured["channels"], 1)

    def test_a_clip_with_high_peaks_comes_to_the_target_without_clipping(self):
        clip = speechlike(1.5, 0.02, seed=2)
        clip[RATE : RATE + 40] = 0.9  # a click
        with tempfile.TemporaryDirectory() as folder:
            measured = normalise(clip, RATE, Path(folder) / "clip.mp3")
        self.assertLessEqual(abs(measured["loudness"] + 18), 0.5, measured)
        self.assertLessEqual(measured["peak"], -1.0, measured)

    def test_a_long_recording_too(self):
        with tempfile.TemporaryDirectory() as folder:
            measured = normalise(speechlike(40, 0.3, seed=3), RATE, Path(folder) / "recording.mp3")
        self.assertLessEqual(abs(measured["loudness"] + 18), 0.5, measured)


class Silence(unittest.TestCase):
    def test_the_speech_ends_where_the_last_sound_ends(self):
        clip = speechlike(2.0, 0.1)
        self.assertAlmostEqual(speech_end(clip, RATE), 2.3, delta=0.15)
        self.assertEqual(speech_end(np.zeros(RATE, np.float32), RATE), 0.0)

    def test_words_that_begin_after_the_speech_are_set_apart(self):
        words = [(0.3, " Guten"), (0.6, " Tag."), (2.4, " Untertitelung"), (2.6, " des"), (2.7, " ZDF.")]
        self.assertEqual(split_at_silence(words, 2.3), ("Guten Tag.", "Untertitelung des ZDF."))

    def test_only_a_run_at_the_very_end(self):
        # A word with a late time stamp followed by one within the speech is not after it.
        words = [(0.3, " Guten"), (2.5, " Tag"), (1.0, " heute.")]
        self.assertEqual(split_at_silence(words, 2.3), ("Guten Tag heute.", ""))
        self.assertEqual(split_at_silence([], 2.3), ("", ""))


if __name__ == "__main__":
    unittest.main()
