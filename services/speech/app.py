"""Speech to text for Vashabid (#149): faster-whisper on the processor, beside the site and reachable only from it.

POST /transcribe takes one recording as the body and answers its text, its words with their times, the language
probability and its length. GET /health answers 200 once the model is loaded, 503 before. One recording is transcribed
at a time; the others wait their turn. Nothing is written to disk, and the log holds no text and no sound: only sizes,
lengths and timings. See README.md and ADR 0011.
"""

import io
import json
import logging
import os
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import av
import numpy as np

# The most the site sends: Next.js lets no more through.
MAX_BYTES = 10 * 1024 * 1024
# The longest recording heard: a step takes 2 minutes at most. A small file can hold hours of sound, so its header is
# checked first, and decoding stops here whatever the header says.
MAX_SECONDS = 130
# What the model hears: 16 000 samples a second, of one channel.
RATE = 16000

# Recordings that may wait for their turn. More are refused with 503: the site keeps the recording waiting and sends it
# again every few minutes, however long that lasts.
MAX_WAITING = 20

# The settings of the test on the target server: the library's defaults (fallback temperatures, the previous text)
# ended in nonsense on long recordings, and without voice detection the model invented closing lines.
SETTINGS = {
    "beam_size": 5,
    "condition_on_previous_text": False,
    "initial_prompt": None,
    "language": "de",
    "temperature": 0.0,
    "vad_filter": True,
    "word_timestamps": True,
}

log = logging.getLogger("speech")


class NotAudio(ValueError):
    """What can't be read as sound."""


class TooLong(ValueError):
    """Sound longer than MAX_SECONDS."""


def limited(chunks, max_samples):
    """The chunks of samples joined, taken one after another: TooLong as soon as there are more than max_samples."""
    taken = []
    count = 0
    for chunk in chunks:
        count += len(chunk)
        if count > max_samples:
            raise TooLong()
        taken.append(chunk)
    return np.concatenate(taken) if taken else np.zeros(0, dtype=np.int16)


def decode(audio, max_seconds=MAX_SECONDS):
    """The sound as faster-whisper wants it (float32, 16 kHz, one channel), decoded here so that its length is bounded."""
    try:
        container = av.open(io.BytesIO(audio), mode="r", metadata_errors="ignore")
    except av.error.FFmpegError as error:
        raise NotAudio() from error
    with container:
        if not container.streams.audio:
            raise NotAudio()
        stream = container.streams.audio[0]
        said = [container.duration / av.time_base if container.duration else 0]
        if stream.duration and stream.time_base:
            said.append(float(stream.duration * stream.time_base))
        if max(said) > max_seconds:
            raise TooLong()
        resampler = av.audio.resampler.AudioResampler(format="s16", layout="mono", rate=RATE)

        def chunks():
            try:
                for frame in container.decode(stream):
                    frame.pts = None
                    for out in resampler.resample(frame):
                        yield out.to_ndarray().reshape(-1)
                for out in resampler.resample(None):
                    yield out.to_ndarray().reshape(-1)
            except av.error.FFmpegError as error:
                raise NotAudio() from error

        samples = limited(chunks(), max_samples=max_seconds * RATE)
    if len(samples) == 0:
        raise NotAudio()
    return samples.astype(np.float32) / 32768.0


def load_whisper():
    """The model, once: it takes seconds and about 1 GB of memory."""
    from faster_whisper import WhisperModel

    model = os.environ.get("SPEECH_MODEL", "jimmymeister/whisper-large-v3-turbo-german-ct2")
    threads = int(os.environ.get("SPEECH_THREADS", "4"))
    return WhisperModel(model, device="cpu", compute_type="int8", cpu_threads=threads)


class Transcriber:
    """Loads the model in the background and transcribes one recording at a time, in the order they arrive."""

    def __init__(self, load=load_whisper, decode=decode):
        self._load = load
        self._decode = decode
        self._model = None
        self._ready = threading.Event()
        self._turn = threading.Lock()
        self._count = threading.Lock()
        self._waiting = 0

    def start(self):
        threading.Thread(target=self._load_model, daemon=True).start()

    def _load_model(self):
        started = time.monotonic()
        self._model = self._load()
        self._ready.set()
        log.info("model loaded in %.1f s", time.monotonic() - started)

    @property
    def ready(self):
        return self._ready.is_set()

    @property
    def has_room(self):
        """Whether one more may wait now: asked before a body is read, so that a full queue reads nothing."""
        with self._count:
            return self._waiting < MAX_WAITING

    def transcribe(self, audio):
        """The transcript, or None when too many recordings wait. Raises NotAudio or TooLong."""
        with self._count:
            if self._waiting >= MAX_WAITING:
                return None
            self._waiting += 1
        try:
            with self._turn:
                return self._transcribe(audio)
        finally:
            with self._count:
                self._waiting -= 1

    def _transcribe(self, audio):
        segments, info = self._model.transcribe(self._decode(audio), **SETTINGS)
        words = []
        texts = []
        # The segments come as they are made: the work happens here.
        for segment in segments:
            texts.append(segment.text)
            for word in segment.words or []:
                words.append(
                    {"end": round(word.end, 2), "probability": round(word.probability, 3), "start": round(word.start, 2), "word": word.word}
                )
        return {
            "duration": round(info.duration, 2),
            "language_probability": round(info.language_probability, 3),
            "text": "".join(texts).strip(),
            "words": words,
        }


def handler_for(transcriber, timeout_seconds=30):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"
        # Seconds a client may stay silent while it sends: one that stops holds no thread for good.
        timeout = timeout_seconds

        def _answer(self, status, body):
            data = json.dumps(body).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            if self.path != "/health":
                return self._answer(404, {"error": "not-found"})
            if transcriber.ready:
                return self._answer(200, {"status": "ready"})
            return self._answer(503, {"status": "loading"})

        def do_POST(self):
            if self.path != "/transcribe":
                return self._answer(404, {"error": "not-found"})
            try:
                size = int(self.headers.get("Content-Length", ""))
            except ValueError:
                return self._answer(411, {"error": "length-required"})
            if size < 0:
                self.close_connection = True
                return self._answer(400, {"error": "bad-length"})
            if size > MAX_BYTES:
                self.close_connection = True
                return self._answer(413, {"error": "too-large"})
            # Nothing of the body is read for a refusal: the connection is closed instead.
            if not transcriber.ready:
                self.close_connection = True
                return self._answer(503, {"error": "loading"})
            if not transcriber.has_room:
                self.close_connection = True
                return self._answer(503, {"error": "busy"})
            audio = self.rfile.read(size)
            if len(audio) != size:
                self.close_connection = True
                return self._answer(400, {"error": "incomplete"})
            started = time.monotonic()
            try:
                result = transcriber.transcribe(audio)
            except TooLong:
                return self._answer(422, {"error": "too-long"})
            except NotAudio:
                return self._answer(415, {"error": "not-audio"})
            except Exception as error:  # noqa: BLE001 - the log gets the kind of error and nothing of the recording
                log.error("transcription failed (%s)", type(error).__name__)
                return self._answer(500, {"error": "failed"})
            if result is None:
                return self._answer(503, {"error": "busy"})
            log.info("%d bytes, %.1f s of sound, in %.1f s", size, result["duration"], time.monotonic() - started)
            return self._answer(200, result)

        def log_message(self, format, *args):  # noqa: A002 - the name of the method it replaces
            # The standard log names the client and the request line; ours is above.
            pass

    return Handler


def serve(transcriber, host="0.0.0.0", port=8000, timeout=30):
    server = ThreadingHTTPServer((host, port), handler_for(transcriber, timeout))
    server.daemon_threads = True
    return server


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    transcriber = Transcriber()
    transcriber.start()
    port = int(os.environ.get("PORT", "8000"))
    log.info("listening on port %d", port)
    serve(transcriber, port=port).serve_forever()
