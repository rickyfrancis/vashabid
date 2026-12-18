"""Loudness of the audio of `pnpm exam:audio` (#146), and what speech-to-text heard after the speech ended.

Needs only numpy and ffmpeg, so that it can be tested without the speech models: `test_loudness.py` next to it.
"""

import json
import re
import subprocess
from pathlib import Path

import numpy as np


def ffmpeg(*args: str, data: bytes | None = None) -> subprocess.CompletedProcess:
    return subprocess.run(["ffmpeg", "-hide_banner", "-nostdin", "-v", "info", *args], input=data, capture_output=True, check=True)


def _summary(*source: str, data: bytes | None = None) -> dict:
    """Integrated loudness (LUFS) and true peak (dBTP) by EBU R128."""
    text = ffmpeg(*source, "-af", "ebur128=peak=true", "-f", "null", "-", data=data).stderr.decode()
    text = text[text.rindex("Summary:") :]
    return {
        "loudness": float(re.search(r"I:\s+(-?[\d.]+) LUFS", text).group(1)),
        "peak": float(re.search(r"Peak:\s+(-?[\d.]+|-inf) dBFS", text).group(1)),
    }


def measure(file: Path) -> dict:
    probe = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=channels:format=duration", "-of", "json", str(file)], capture_output=True, check=True).stdout)
    return {"channels": probe["streams"][0]["channels"], **_summary("-i", str(file)), "seconds": round(float(probe["format"]["duration"]), 2)}


def normalise(samples: np.ndarray, rate: int, output: Path, *, target: float = -18.0, max_peak: float = -1.5, bitrate: str = "64k") -> dict:
    """
    Writes `samples` as a mono MP3 at `target` LUFS with its true peak at most `max_peak` dBTP, and returns its measure.

    Measured, then brought there with a plain gain and a limiter for the peaks; the MP3 is measured again and the gain
    corrected until it is within 0.3 LU. One pass of ffmpeg's loudnorm missed short clips by up to 3.5 LU.
    """
    data = samples.astype(np.float32).tobytes()
    source = ("-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "pipe:0")
    gain = target - _summary(*source, data=data)["loudness"]
    # Room for what MP3 adds to the peaks.
    limit = 10 ** ((max_peak - 1.0) / 20)
    output.parent.mkdir(parents=True, exist_ok=True)
    measured: dict = {}
    for _ in range(5):
        chain = f"volume={gain:.3f}dB,alimiter=limit={limit:.5f}:level=false:latency=true:attack=2:release=60"
        ffmpeg("-y", *source, "-af", chain, "-ac", "1", "-c:a", "libmp3lame", "-b:a", bitrate, str(output), data=data)
        measured = measure(output)
        off = target - measured["loudness"]
        if abs(off) <= 0.3 and measured["peak"] <= max_peak:
            break
        gain += off
    return measured


def speech_end(samples: np.ndarray, rate: int, *, threshold_db: float = -45.0, frame_ms: int = 20) -> float:
    """The second where the last sound louder than `threshold_db` (RMS of a short frame, dBFS) ends."""
    frame = max(1, int(rate * frame_ms / 1000))
    count = len(samples) // frame
    if count == 0:
        return 0.0
    rms = np.sqrt(np.mean(samples[: count * frame].reshape(count, frame).astype(np.float64) ** 2, axis=1))
    loud = np.nonzero(rms > 10 ** (threshold_db / 20))[0]
    return 0.0 if len(loud) == 0 else (loud[-1] + 1) * frame / rate


def split_at_silence(words: list[tuple[float, str]], end: float) -> tuple[str, str]:
    """
    What was heard, by (start second, word): the words up to the end of the speech, and those after it that begin in
    the silence at the end. Only a run of words at the very end counts as after it.
    """
    cut = len(words)
    while cut > 0 and words[cut - 1][0] >= end:
        cut -= 1
    join = lambda part: "".join(word for _, word in part).strip()
    return join(words[:cut]), join(words[cut:])
