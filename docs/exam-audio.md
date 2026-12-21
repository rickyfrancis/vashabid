# Making the audio of the listening tasks and study letters

The recordings of *Hören* are made once, on a developer's computer, and come in with the exam bundle (ADR 0010).

```bash
pnpm exam:audio <folder>                         # makes what is missing or changed, checks it, writes audio/manifest.json
pnpm exam:audio <folder> --tasks hoeren-1-01,…   # only these tasks
pnpm exam:audio <folder> --heard audio/samples/voice-kerstin.mp3 …   # records that a person listened
pnpm exam:check <folder>                         # errs on audio made from an older transcript
pnpm import:exam <folder>                        # brings the audio that passed its check
```

## Setting it up, once

The command calls a Python tool (`scripts/exam-audio/speak.py`) in an environment of its own. Everything it needs is
downloaded here, once; after that it runs without a network connection and sends nothing anywhere.

```bash
export EXAM_AUDIO_HOME=~/.cache/vashabid-exam-audio      # the default
uv venv --python 3.12 "$EXAM_AUDIO_HOME/venv"
VIRTUAL_ENV="$EXAM_AUDIO_HOME/venv" uv pip install piper-tts faster-whisper
"$EXAM_AUDIO_HOME/venv/bin/python" -m piper.download_voices --download-dir "$EXAM_AUDIO_HOME/voices" de_DE-thorsten-high de_DE-kerstin-medium
"$EXAM_AUDIO_HOME/venv/bin/python" -c "from faster_whisper import download_model; download_model('large-v3-turbo', output_dir='$EXAM_AUDIO_HOME/whisper/large-v3-turbo')"
```

It also needs `ffmpeg` and `ffprobe` with `libmp3lame` and `rubberband`. Settings, all optional:

| Variable | Default | |
| --- | --- | --- |
| `EXAM_AUDIO_HOME` | `~/.cache/vashabid-exam-audio` | where the folders below are |
| `EXAM_AUDIO_PYTHON`, `EXAM_AUDIO_VOICES`, `EXAM_AUDIO_TRANSCRIBER` | `venv/bin/python`, `voices`, `whisper/large-v3-turbo` in it | |
| `EXAM_AUDIO_MAX_DIFFERENCE` | `0.05` | the share of words that may be heard differently |
| `EXAM_AUDIO_THREADS` | `2` | processor threads for speaking and transcribing |

## What it makes

- `audio/tasks/<key>.mp3`: the recording of each listening task. Its turns follow each other with a pause of 0.7 s, each in the
  voice of its speaker.
- `audio/dictation/<key>-<n>.mp3`: Hören 1 and 2 only, each sentence with a number, time, date, price or name, for dictation.
- `audio/samples/`: a sample of every voice in use, for a person to listen to.
- `audio/manifest.json`: for each task the voice of each speaker, the speech model and the speech-to-text model with their
  versions, a hash of the transcript, the length and the checks of each file, and which samples a person has heard.
- `audio/LICENCES.md`: the licence of each voice.

Files are mono MP3 (64 kbit/s), brought to −18 LUFS with a true peak of at most −1 dBTP: every current browser plays them,
Safari on a phone too. Loudness is measured, set with a gain and a limiter for the peaks, and the MP3 measured again until it
is within 0.3 LU (`scripts/exam-audio/loudness.py`; its tests: `<venv>/bin/python scripts/exam-audio/test_loudness.py`). Numbers, times, dates, prices, abbreviations and spelled names are read as German speakers say them
(`src/lib/exam-audio/spoken-german.ts`).

## Study letters

A folder with a `study/` folder gets a recording of **every sentence** of every study letter too: greeting, opening, the
points' sentences, their A2 versions, closing and sign-off. `--tasks` leaves them alone.

- **One voice per letter**, *thorsten* or *kerstin* as they are, at normal speed, chosen by the letter's key, so that it
  stays the same every time and both are heard across the letters.
- `audio/study/<letter>_<sentence>.mp3`, listed in `audio/manifest.json` under `study`. The command writes each file name
  into the sentence's `audio` field and changes nothing else in the letter's file.
- Each clip is checked against its sentence like the listening audio; one that fails is made once more with another variant
  of the voice. A sentence is made again only when its text, the voice, the speech model or the settings change.
- `pnpm exam:check` errs when a sentence's `audio` was not made for it, was made from an older text, or its file is
  missing or changed. A clip that failed its check is a warning and is not imported.
- The import stores a clip as `<hash of the sentence>-<hash of the file>.mp3` in the private `exam-audio` folder and writes
  that name into the stored letter. A sentence changed in the admin area afterwards is not read aloud until its audio is
  made again. The site serves a clip only to accounts with the exam feature, `private, no-store`.
- `pnpm exam:check` also warns of a recording that its sentence does not name (a letter made again without its `audio`
  names would lose its audio at the next import) and of one for a sentence the letter no longer has.
- **A letter edited in the admin area:** the names are part of the stored letter, so a later import that brings other
  recordings for it (a new clip, or an old one made again) is an import conflict like any other change to an edited letter:
  the new audio stays off until somebody settles the conflict in the admin area. Listening audio has a collection of its own and
  is not held up that way.

## The voices

Two voices of Piper whose licence allows commercial use, *thorsten* and *kerstin* (CC0-1.0), each as it is (`thorsten`),
lower and slower (`-tief`) and higher and faster (`-hell`). Two speakers of one task never share a voice, a speaker keeps
theirs in every turn, and the tasks of one form take turns. A task keeps its voices when it is made again. Seniors and
teenagers speak with an adult voice; the command lists them. A child has no voice: such a task gets no audio, and the command
says so.

## The checks

1. **Transcribing again.** faster-whisper (German, large-v3-turbo) transcribes each file. After both texts are read as they
   are said, without case and punctuation, at most 5 % of the words may differ, and every number, time, date, price and name
   must be there. A name counts when it sounds the same (Kölner Phonetik): speech-to-text can't know how a name is spelled.
   Words it hears in the silence after the last sound are kept in the manifest (`ignored`) but not compared: it invents
   words there.
   It writes "die Sieben. Danach" and "im zweiten Stock" alike ("die 7. Danach", "im 2. Stock"), so such a digit is read as
   a number or as an ordinal, whichever is closer to the transcript.
2. **Listening.** Speech-to-text can hide a word said wrongly. Listen to every voice's sample and to every file that failed,
   then mark them with `--heard`. A sample that is made again must be heard again.

A file that fails is made once more with other voices of the same gender (a dictation clip with another variant of its
speaker's voice), and kept if that passes. A file that fails both times is listed with both differences and is not
imported. Change the transcript (a spelled-out abbreviation, a
number in words), or listen and decide to raise the limit.

## Made again only when needed

A task's files are made again when its transcript, its voices, the speech model or these settings change, and when what
the speech model is given changes: a change to `spoken-german.ts` (how numbers, dates and abbreviations are read) makes
again exactly the tasks it reads otherwise. Tasks made before #162 have no record of that, so the first run after it
makes every task once. Otherwise the command leaves them as they are. `pnpm exam:check` errs when a task's audio is from an older transcript, and the import
leaves out audio whose transcript is not the one stored (an editor changed it in the admin area). The site, too, plays a task's
audio only while the task's transcript is the one it was made from: a task whose transcript is changed in the admin area
afterwards is not offered for listening until its audio is made again, and a copy of a task with the same transcript has
the same audio.

How long it takes: about one second for each second of audio with two threads, so roughly an hour for 50 minutes.
