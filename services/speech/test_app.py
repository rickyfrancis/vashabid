"""Tests of the speech service, run by hand (CI runs no speech model):

    python -m unittest test_app                                # with a stand-in for the model, in a second
    SPEECH_MODEL=/path/to/model python -m unittest test_app    # also with the real model and the tiny recording

The real model needs faster-whisper (requirements.txt) and takes about 2 GB of memory.
"""

import http.client
import json
import os
import threading
import time
import unittest
from pathlib import Path
from types import SimpleNamespace

import app

RECORDING = Path(__file__).parent / "tests" / "hallo.ogg"


class StandInModel:
    """Answers like faster-whisper, slowly, and counts how many recordings it has at once."""

    def __init__(self, seconds=0.2):
        self.seconds = seconds
        self.at_once = 0
        self.most_at_once = 0
        self.settings = None

    def transcribe(self, audio, **settings):
        self.settings = settings
        sound = audio.read()
        if not sound.startswith(b"OggS"):
            raise ValueError("Invalid data found when processing input")
        self.at_once += 1
        self.most_at_once = max(self.most_at_once, self.at_once)
        time.sleep(self.seconds)
        self.at_once -= 1
        words = [SimpleNamespace(end=0.6, probability=0.91, start=0.2, word=" Guten"), SimpleNamespace(end=1.1, probability=0.88, start=0.7, word=" Tag.")]
        segments = iter([SimpleNamespace(text=" Guten Tag.", words=words)])
        return segments, SimpleNamespace(duration=1.5, language_probability=0.99)


class Service:
    def __init__(self, load):
        self.transcriber = app.Transcriber(load)
        self.server = app.serve(self.transcriber, host="127.0.0.1", port=0)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def stop(self):
        self.server.shutdown()
        self.server.server_close()

    def ask(self, method, path, body=None, timeout=600):
        connection = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=timeout)
        connection.request(method, path, body=body, headers={"Content-Type": "application/octet-stream"} if body is not None else {})
        response = connection.getresponse()
        answer = json.loads(response.read() or b"null")
        connection.close()
        return response.status, answer

    def wait_until_ready(self, seconds=120):
        deadline = time.monotonic() + seconds
        while time.monotonic() < deadline:
            if self.ask("GET", "/health")[0] == 200:
                return
            time.sleep(0.1)
        raise AssertionError("the model did not load")


class WithStandIn(unittest.TestCase):
    def setUp(self):
        self.model = StandInModel()
        self.loaded = threading.Event()

        def load():
            self.loaded.wait(5)
            return self.model

        self.service = Service(load)
        self.service.transcriber.start()

    def tearDown(self):
        self.loaded.set()
        self.service.stop()

    def test_health_answers_once_the_model_is_loaded(self):
        self.assertEqual(self.service.ask("GET", "/health"), (503, {"status": "loading"}))
        self.assertEqual(self.service.ask("POST", "/transcribe", b"OggS")[0], 503)
        self.loaded.set()
        self.service.wait_until_ready()
        self.assertEqual(self.service.ask("GET", "/health"), (200, {"status": "ready"}))

    def test_a_recording_gives_its_text_words_times_language_probability_and_length(self):
        self.loaded.set()
        self.service.wait_until_ready()
        status, answer = self.service.ask("POST", "/transcribe", b"OggS and the rest")
        self.assertEqual(status, 200)
        self.assertEqual(
            answer,
            {
                "duration": 1.5,
                "language_probability": 0.99,
                "text": "Guten Tag.",
                "words": [
                    {"end": 0.6, "probability": 0.91, "start": 0.2, "word": " Guten"},
                    {"end": 1.1, "probability": 0.88, "start": 0.7, "word": " Tag."},
                ],
            },
        )

    def test_the_settings_are_those_of_the_test_on_the_server(self):
        self.loaded.set()
        self.service.wait_until_ready()
        self.service.ask("POST", "/transcribe", b"OggS")
        self.assertEqual(
            self.model.settings,
            {
                "beam_size": 5,
                "condition_on_previous_text": False,
                "initial_prompt": None,
                "language": "de",
                "temperature": 0.0,
                "vad_filter": True,
                "word_timestamps": True,
            },
        )

    def test_one_recording_at_a_time_and_the_others_wait(self):
        self.loaded.set()
        self.service.wait_until_ready()
        answers = []
        asking = [threading.Thread(target=lambda: answers.append(self.service.ask("POST", "/transcribe", b"OggS")[0])) for _ in range(4)]
        for thread in asking:
            thread.start()
        for thread in asking:
            thread.join()
        self.assertEqual(answers, [200, 200, 200, 200])
        self.assertEqual(self.model.most_at_once, 1)

    def test_what_is_no_sound_and_what_is_too_large_are_refused(self):
        self.loaded.set()
        self.service.wait_until_ready()
        self.assertEqual(self.service.ask("POST", "/transcribe", b"not a recording"), (415, {"error": "not-audio"}))
        # Refused by its length alone: nothing of it is read.
        connection = http.client.HTTPConnection("127.0.0.1", self.service.server.server_port, timeout=10)
        connection.putrequest("POST", "/transcribe")
        connection.putheader("Content-Length", str(app.MAX_BYTES + 1))
        connection.endheaders()
        self.assertEqual(connection.getresponse().status, 413)
        connection.close()
        self.assertEqual(self.service.ask("GET", "/elsewhere")[0], 404)

    def test_the_log_holds_neither_text_nor_sound(self):
        self.loaded.set()
        self.service.wait_until_ready()
        with self.assertLogs("speech", level="INFO") as logged:
            self.service.ask("POST", "/transcribe", b"OggS secret sound")
        self.assertNotIn("Guten", "\n".join(logged.output))
        self.assertNotIn("secret", "\n".join(logged.output))


@unittest.skipUnless(os.environ.get("SPEECH_MODEL"), "set SPEECH_MODEL to the model (a folder or its name) to try the real one")
class WithTheRealModel(unittest.TestCase):
    def test_the_tiny_recording_is_heard_in_german(self):
        service = Service(app.load_whisper)
        service.transcriber.start()
        try:
            service.wait_until_ready(seconds=600)
            started = time.monotonic()
            status, answer = service.ask("POST", "/transcribe", RECORDING.read_bytes())
            print(f"\n{answer['duration']} s of sound in {time.monotonic() - started:.1f} s: {answer['text']!r}")
            self.assertEqual(status, 200)
            self.assertIn("wohne", answer["text"].lower())
            self.assertGreater(len(answer["words"]), 3)
        finally:
            service.stop()


if __name__ == "__main__":
    unittest.main()
