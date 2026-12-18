"""The speech tool of `pnpm exam:audio` (#146, ADR 0010): speaks with Piper and transcribes again with faster-whisper.

A separate tool, not part of the site: it runs in its own Python environment, and Piper's licence (GPL-3.0) stays with
it. Nothing is sent anywhere: the models are read from folders on this computer, and the Hugging Face libraries are told
to stay offline.

It reads one JSON request per line and answers each with one line:

  {"about": true}
    -> {"model": "piper-tts 1.9.2", "transcriber": "faster-whisper 1.2.1 large-v3-turbo"}
  {"output": "/abs/file.mp3", "pauseMs": 700, "turns": [{"text": "...", "voice": {"model": "de_DE-kerstin-medium",
   "semitones": 0, "tempo": 1}}]}
    -> {"seconds": 12.3, "channels": 1, "loudness": -18.0, "peak": -1.6, "heard": "..."}
  A failure: {"error": "..."}

Usage: speak.py --voices <folder with the .onnx voices> --transcriber <folder of the faster-whisper model> [--threads 2]
"""

import os

# Before the libraries are loaded: they would look for newer models on the network otherwise.
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"

import argparse
import json
import re
import subprocess
import sys
from importlib.metadata import version
from pathlib import Path

import numpy as np
import onnxruntime
from faster_whisper import WhisperModel
from piper import PiperVoice
from piper.config import PiperConfig, SynthesisConfig

LOUDNESS = -18.0
TRUE_PEAK = -1.5
BITRATE = "64k"


def ffmpeg(*args: str, data: bytes | None = None) -> subprocess.CompletedProcess:
    return subprocess.run(["ffmpeg", "-hide_banner", "-nostdin", "-v", "info", *args], input=data, capture_output=True, check=True)


class Speaker:
    def __init__(self, voices: Path, transcriber: Path, threads: int):
        self.voices_folder = voices
        self.threads = threads
        self.voices: dict[str, PiperVoice] = {}
        self.whisper = WhisperModel(str(transcriber), device="cpu", compute_type="int8", cpu_threads=threads)
        self.transcriber_name = transcriber.name

    def voice(self, model: str) -> PiperVoice:
        if model not in self.voices:
            path = self.voices_folder / f"{model}.onnx"
            options = onnxruntime.SessionOptions()
            options.intra_op_num_threads = self.threads
            options.inter_op_num_threads = 1
            with open(f"{path}.json", encoding="utf-8") as config:
                self.voices[model] = PiperVoice(
                    config=PiperConfig.from_dict(json.load(config)),
                    session=onnxruntime.InferenceSession(str(path), sess_options=options, providers=["CPUExecutionProvider"]),
                )
        return self.voices[model]

    def about(self) -> dict:
        return {
            "model": f"piper-tts {version('piper-tts')}",
            "transcriber": f"faster-whisper {version('faster-whisper')} {self.transcriber_name}",
        }

    def turn(self, text: str, voice: dict, rate: int) -> np.ndarray:
        """One turn as float samples at `rate`, higher or lower and faster or slower as the voice says."""
        piper = self.voice(voice["model"])
        audio = np.concatenate([chunk.audio_float_array for chunk in piper.synthesize(text, SynthesisConfig())])
        filters = [f"aresample={rate}"]
        if voice["semitones"] != 0 or voice["tempo"] != 1:
            filters.insert(0, f"rubberband=pitch={2 ** (voice['semitones'] / 12):.6f}:tempo={voice['tempo']:.4f}")
        raw = ffmpeg("-f", "f32le", "-ar", str(piper.config.sample_rate), "-ac", "1", "-i", "pipe:0", "-af", ",".join(filters), "-f", "f32le", "pipe:1", data=audio.astype(np.float32).tobytes()).stdout
        return np.frombuffer(raw, np.float32)

    def speak(self, request: dict) -> dict:
        rate = 22050
        pause = np.zeros(int(rate * request["pauseMs"] / 1000), np.float32)
        lead = np.zeros(int(rate * 0.3), np.float32)
        parts = [lead]
        for index, turn in enumerate(request["turns"]):
            if index > 0:
                parts.append(pause)
            parts.append(self.turn(turn["text"], turn["voice"], rate))
        parts.append(lead)
        audio = np.concatenate(parts).astype(np.float32).tobytes()
        source = ("-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "pipe:0")

        # Two passes of EBU R128 loudness: measure, then bring every file to the same loudness without clipping.
        measured = ffmpeg(*source, "-af", f"loudnorm=I={LOUDNESS}:TP={TRUE_PEAK}:LRA=11:print_format=json", "-f", "null", "-", data=audio).stderr.decode()
        values = json.loads(measured[measured.rindex("{") : measured.rindex("}") + 1])
        normalised = (
            f"loudnorm=I={LOUDNESS}:TP={TRUE_PEAK}:LRA=11:measured_I={values['input_i']}:measured_TP={values['input_tp']}"
            f":measured_LRA={values['input_lra']}:measured_thresh={values['input_thresh']}:offset={values['target_offset']}:linear=true"
        )
        output = Path(request["output"])
        output.parent.mkdir(parents=True, exist_ok=True)
        ffmpeg("-y", *source, "-af", f"{normalised},aresample={rate}", "-ac", "1", "-c:a", "libmp3lame", "-b:a", BITRATE, str(output), data=audio)
        return {**self.measure(output), "heard": self.transcribe(output)}

    def measure(self, file: Path) -> dict:
        probe = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=channels:format=duration", "-of", "json", str(file)], capture_output=True, check=True).stdout)
        summary = ffmpeg("-i", str(file), "-af", "ebur128=peak=true", "-f", "null", "-").stderr.decode()
        summary = summary[summary.rindex("Summary:") :]
        return {
            "channels": probe["streams"][0]["channels"],
            "loudness": float(re.search(r"I:\s+(-?[\d.]+) LUFS", summary).group(1)),
            "peak": float(re.search(r"Peak:\s+(-?[\d.]+|-inf) dBFS", summary).group(1)),
            "seconds": round(float(probe["format"]["duration"]), 2),
        }

    def transcribe(self, file: Path) -> str:
        pcm = np.frombuffer(ffmpeg("-i", str(file), "-ar", "16000", "-ac", "1", "-f", "f32le", "pipe:1").stdout, np.float32)
        segments, _ = self.whisper.transcribe(pcm, language="de", beam_size=5, condition_on_previous_text=False)
        return " ".join(segment.text.strip() for segment in segments)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--voices", required=True, type=Path)
    parser.add_argument("--transcriber", required=True, type=Path)
    parser.add_argument("--threads", default=2, type=int)
    args = parser.parse_args()
    speaker = Speaker(args.voices, args.transcriber, args.threads)
    for line in sys.stdin:
        if not line.strip():
            continue
        try:
            request = json.loads(line)
            answer = speaker.about() if request.get("about") else speaker.speak(request)
        except Exception as error:  # Every request gets an answer, so that the command can say what went wrong.
            detail = error.stderr.decode(errors="replace")[-500:] if isinstance(error, subprocess.CalledProcessError) else ""
            answer = {"error": f"{type(error).__name__}: {error} {detail}".strip()}
        print(json.dumps(answer, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
