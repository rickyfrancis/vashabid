"""Tests of the speech service, run by hand (CI runs no speech model):

    python -m unittest test_app                                # with a stand-in for the model, in a second
    SPEECH_MODEL=/path/to/model python -m unittest test_app    # also with the real model and the tiny recording

The real model needs faster-whisper (requirements.txt) and takes about 2 GB of memory.
"""

import http.client
import itertools
import json
import os
import threading
import time
import unittest
from pathlib import Path
from types import SimpleNamespace

import io
import wave

import app

RECORDING = Path(__file__).parent / "tests" / "hallo.ogg"


def silence(seconds, rate=8000):
    """A WAV file of silence: its header says how long it is."""
    out = io.BytesIO()
    with wave.open(out, "wb") as sound:
        sound.setnchannels(1)
        sound.setsampwidth(2)
        sound.setframerate(rate)
        sound.writeframes(bytes(2 * rate * seconds))
    return out.getvalue()


class StandInModel:
    """Answers like faster-whisper, slowly, and counts how many recordings it has at once."""

    def __init__(self, seconds=0.2):
        self.seconds = seconds
        self.at_once = 0
        self.most_at_once = 0
        self.settings = None

    def transcribe(self, audio, **settings):
        """Gets the decoded sound: 16 000 samples a second, as faster-whisper wants them."""
        self.settings = settings
        self.samples = len(audio)
        self.at_once += 1
        self.most_at_once = max(self.most_at_once, self.at_once)
        time.sleep(self.seconds)
        self.at_once -= 1
        words = [SimpleNamespace(end=0.6, probability=0.91, start=0.2, word=" Guten"), SimpleNamespace(end=1.1, probability=0.88, start=0.7, word=" Tag.")]
        segments = iter([SimpleNamespace(text=" Guten Tag.", words=words)])
        return segments, SimpleNamespace(duration=1.5, language_probability=0.99)


class Service:
    def __init__(self, load, timeout=30):
        self.transcriber = app.Transcriber(load)
        self.server = app.serve(self.transcriber, host="127.0.0.1", port=0, timeout=timeout)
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
        self.assertEqual(self.service.ask("POST", "/transcribe", RECORDING.read_bytes())[0], 503)
        self.loaded.set()
        self.service.wait_until_ready()
        self.assertEqual(self.service.ask("GET", "/health"), (200, {"status": "ready"}))

    def test_a_recording_gives_its_text_words_times_language_probability_and_length(self):
        self.loaded.set()
        self.service.wait_until_ready()
        status, answer = self.service.ask("POST", "/transcribe", RECORDING.read_bytes())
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
        self.service.ask("POST", "/transcribe", RECORDING.read_bytes())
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
        asking = [threading.Thread(target=lambda: answers.append(self.service.ask("POST", "/transcribe", RECORDING.read_bytes())[0])) for _ in range(4)]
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

    def test_a_recording_longer_than_the_limit_is_refused_by_its_header_before_the_model_hears_it(self):
        self.loaded.set()
        self.service.wait_until_ready()
        started = time.monotonic()
        self.assertEqual(self.service.ask("POST", "/transcribe", silence(app.MAX_SECONDS + 70)), (422, {"error": "too-long"}))
        self.assertLess(time.monotonic() - started, 2)
        self.assertIsNone(getattr(self.model, "samples", None))
        # Just within it is heard.
        self.assertEqual(self.service.ask("POST", "/transcribe", silence(app.MAX_SECONDS - 10))[0], 200)
        self.assertEqual(self.model.samples, (app.MAX_SECONDS - 10) * app.RATE)

    def test_the_sound_is_decoded_only_up_to_the_limit_whatever_the_header_says(self):
        # Sound that never ends: decoding stops at the limit.
        endless = itertools.repeat(app.np.zeros(16000, dtype=app.np.int16))
        with self.assertRaises(app.TooLong):
            app.limited(endless, max_samples=5 * 16000)
        self.assertEqual(len(app.limited(iter([app.np.zeros(8000, dtype=app.np.int16)] * 3), max_samples=5 * 16000)), 24000)

    def headers_only(self, length):
        """Asks with headers that announce a body, and sends none of it."""
        connection = http.client.HTTPConnection("127.0.0.1", self.service.server.server_port, timeout=5)
        connection.putrequest("POST", "/transcribe")
        connection.putheader("Content-Length", str(length))
        connection.endheaders()
        return connection

    def test_a_negative_length_is_a_bad_request(self):
        self.loaded.set()
        self.service.wait_until_ready()
        connection = self.headers_only(-1)
        self.assertEqual(connection.getresponse().status, 400)
        connection.close()

    def test_while_loading_or_with_a_full_queue_nothing_of_the_body_is_read(self):
        # Loading: the answer comes although the body never does.
        connection = self.headers_only(1000)
        response = connection.getresponse()
        self.assertEqual((response.status, json.loads(response.read())), (503, {"error": "loading"}))
        connection.close()
        self.loaded.set()
        self.service.wait_until_ready()
        self.service.transcriber._waiting = app.MAX_WAITING
        connection = self.headers_only(1000)
        response = connection.getresponse()
        self.assertEqual((response.status, json.loads(response.read())), (503, {"error": "busy"}))
        connection.close()

    def test_a_client_that_stops_sending_is_let_go(self):
        self.loaded.set()
        self.service.stop()
        self.service = Service(lambda: self.model, timeout=0.5)
        self.service.transcriber.start()
        self.service.wait_until_ready()
        connection = self.headers_only(1000)
        connection.send(b"OggS")
        started = time.monotonic()
        # The server gives up waiting for the rest and closes the connection.
        with self.assertRaises((http.client.RemoteDisconnected, ConnectionResetError, http.client.BadStatusLine)):
            connection.getresponse()
        self.assertLess(time.monotonic() - started, 3)
        connection.close()

    def test_the_log_holds_neither_text_nor_sound(self):
        self.loaded.set()
        self.service.wait_until_ready()
        with self.assertLogs("speech", level="INFO") as logged:
            self.service.ask("POST", "/transcribe", RECORDING.read_bytes())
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
