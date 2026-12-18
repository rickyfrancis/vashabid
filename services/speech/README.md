# Speech service

Speech to text for speaking practice (#149, ADR 0010): [faster-whisper](https://github.com/SYSTRAN/faster-whisper) 1.2.1
with the German-tuned model `jimmymeister/whisper-large-v3-turbo-german-ct2` (Apache 2.0), on the processor. The site
sends it a learner's recording and gets the text back; the recording never leaves our server.

## What it does

- `POST /transcribe`: the body is one recording (WebM, Ogg or MP4, at most 10 MB). The answer:
  `{ "text", "words": [{ "word", "start", "end", "probability" }], "language_probability", "duration" }`, times in
  seconds. `415` for what is no sound, `413` for too large, `503` while the model loads or when 20 recordings wait.
- `GET /health`: `200` once the model is loaded, `503` before.
- One recording at a time; the others wait their turn. The model is loaded once, at the start.
- Settings of the test on the target server: int8, 4 threads, `language="de"`, beam 5, temperature 0, no prompt,
  `condition_on_previous_text=False`, word times, voice detection on. About 9 s for 30 s of speech, 36 s for 2 minutes,
  1.6 GB at the most.
- **Nothing is kept and nothing is logged** but sizes, lengths and timings: the recording is read from the request,
  decoded in memory and forgotten. The container's file system is read-only.

It writes "ss" for "ß", and it silently corrects some mistakes. The site therefore lets the learner correct the
transcript before anything is graded.

## Running it

```sh
docker compose -f services/speech/compose.yml up -d --build
```

The container has no public port and joins the internal network `vashabid-speech`. Put the site's container on that
network too and set `SPEECH_URL=http://speech:8000` for the site. Never route it through the tunnel. It is limited to
3 GB of memory and 4 processors. The image holds the model (about 1.6 GB), so it needs no network at run time.

Without `SPEECH_URL` the site says that transcription is not available; partner mode still works. `SPEECH_URL=fake`
makes up a text while developing (refused in production).

## Tests

CI runs no speech model. The tests are run by hand:

```sh
cd services/speech
python -m unittest test_app                                   # a stand-in for the model, in seconds
SPEECH_MODEL=/path/to/model python -m unittest test_app       # also the real model with tests/hallo.ogg
```

The second needs `pip install -r requirements.txt` and about 2 GB of memory. `tests/hallo.ogg` is a synthetic sentence
made with Piper's `thorsten` voice (CC0).
