# Speech to text runs on our own server, and the learner corrects the transcript before it is graded

Speaking practice (#149) needs what a learner said as text: the AI that grades takes text and pictures, not sound. We
decided to transcribe on our own server, with our own small service (`services/speech`) beside the site and reachable
only from it, so that a learner's voice never leaves the server. The site asks it through an interface of its own
(`src/lib/speech`), with a fake for tests and for running without the service, as it asks the AI (ADR 0009).

- **The model** is faster-whisper 1.2.1 with `jimmymeister/whisper-large-v3-turbo-german-ct2`, a conversion of a
  German-tuned whisper-large-v3-turbo, under Apache 2.0, so it may run for anyone. It was the best of four models in a
  test on the target server, with learner-like and native speech: fewest wrong words, the same speed as the plain turbo
  model. It runs on the processor (int8, 4 threads), one recording at a time: about 9 seconds for 30 seconds of speech,
  36 seconds for 2 minutes, 1.6 GB of memory at the most. The graphics card is not used: it is shared with another app,
  and one run in the test crashed it.
- **Settings**: German, beam 5, temperature 0, no prompt, no previous text, word times, voice detection on. The library's
  defaults ended in nonsense on long recordings, and without voice detection the model invented closing lines.
- **The transcript is corrected before grading.** Every model in the test silently corrected learners' mistakes, this
  one 11 of 43, mostly endings and articles, and sometimes it dropped a sentence. Word probabilities don't show where. So
  the learner reads the transcript beside the recording, corrects it to what they really said, and only that text is
  graded. Grammar mistakes found in speech are a lower bound, and the page says so. "ss" for "ß" is the model's, not the
  learner's.
- **Pronunciation is not graded.** A transcript can't judge an accent, and an invented score would mislead.
- **Recordings are short-lived.** The service keeps nothing. The site keeps a recording only until its transcript is
  confirmed, 7 days at the most; the transcript stays.

## Considered Options

- A provider's speech API: less to run, but the voice would leave our server, with a second provider to agree to.
- whisper.cpp: half as fast on the processor, and it left out whole passages in the test.
- A smaller model (`small`): 2–3 times as fast, but about one accented word in five wrong, which would invent mistakes.
- Grading the raw transcript: no step for the learner, but grades of mistakes the learner never made, or no grade of
  those the model corrected.
