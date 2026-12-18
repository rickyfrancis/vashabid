# Issue 146 Implementation Log: listening practice, its audio, and dictation

## What was achieved

- **Audio is made once, on the maintainer's computer** (ADR 0010): `pnpm exam:audio <bundle>` speaks every *Hören* task and
  every dictation sentence with Piper voices under CC0, re-transcribes each file with faster-whisper and compares the words,
  and writes a manifest with the voices, models, transcript hashes, lengths and checks. A file that fails is listed with its
  differences and is not imported. Voice samples and failed files are listed for a person to hear, and `--heard` records that.
  Unchanged tasks are not made again. `pnpm exam:check` errs on audio of an older transcript. No speech model runs in CI.
- **The import keeps the audio where only the site reads it**, not in the public media, and a bundle without audio still
  imports: its listening tasks are simply not offered.
- **All four parts of *Hören* can be practised on the screen.** In practice the recording plays, pauses, goes back 5 seconds,
  starts again and plays slower, while the items stay in sight. After checking: right or wrong, why in English and simple
  German, and the transcript with its speakers and the passage that proves the answer.
- **Under exam conditions** the items come first with 10 seconds to read each, then one tap plays the recording once, with
  nothing to stop it or go back, then 10 seconds to answer each. The server holds the deadline. The recording is loaded whole
  before it can be played, and after a reload or a lost connection it does not play again.
- **Results, Practise and Today** have *Hören* as they have *Lesen*: right at first try per part, what was wrong coming back, the
  part that needs it most. A task without its recording is never offered, and pages say when there is none.
- **Dictation**: the sentences of a checked practice task of Hören 1 or 2 that hold a number, time, date, price or name, each
  with its own clip to replay as often as one likes and slower. It is checked word by word: digits and words count alike,
  names exactly, case and ß/ss are hints. The results join the account's download and deletion and the privacy policy.

## How it was implemented

- `src/lib/exam-audio`: `spokenGerman` turns times, dates, prices, numbers, spelled names and abbreviations into words. It is
  used to give the speech model the words to say and, on both sides, to compare. `voices.ts` picks voices; `compare.ts` aligns
  words and compares names by how they sound (Kölner Phonetik), because speech-to-text can't know how a name is spelled;
  `make-audio.ts` runs it all against a `SpeechTool`, which is `scripts/exam-audio/speak.py` over JSON lines, one request at a
  time, so tests use a fake one. `load-audio.ts` copies files by their hash into `MEDIA_DIR/exam-audio`.
- **Audio belongs to its transcript, not to a task id.** The `exam-audio` rows hold the transcript hash; the site plays a task's
  audio only while its transcript hashes the same. An edit in the admin area takes the audio away, and a copy keeps it.
- `src/features/exam-area/listening` builds on `item-tasks` like reading: an `ItemTaskService` with a `Recordings` source,
  which offers only tasks with audio and times them (`listeningTime` in `rules.ts`). `playedAt` on the attempt says the
  recording began; the audio route refuses it under exam conditions after that, until the end.
- **The page keeps "played" in `localStorage` until the server has it**, so a reload before the notice arrived cannot play it
  again. The privacy policy names this beside the letter backup.
- **The recording is fetched whole into a `blob:` address**: a slow connection can't stop it half-way, which under exam
  conditions could not be made good. The listening and dictation pages allow `media-src 'self' blob:` without the
  microphone; a page that came by `Link` from another reloads itself once (`useOwnAudioPolicy`).
- `src/features/exam-area/dictation`: `checkDictation` (pure), `DictationService` over `exam-dictations` (one row per check),
  routes for clips and checks. A sentence reaches the page only with its check.

## After the first full run and review 1

- **Loudness by measured gain** (`scripts/exam-audio/loudness.py`): measure, a gain with a limiter for the peaks, measure the
  MP3 again and correct until within 0.3 LU. One pass of loudnorm had left clips of two or three seconds up to 3.5 LU too quiet.
- **A failed file is made once more** with other voices of the same gender, all still different in the task; a dictation
  clip with another variant of its speaker's voice. The second is kept only when it passes; the report says how it failed.
- **A digit with a full stop before a capital is read both ways** in what speech-to-text heard: it writes "die Sieben.
  Danach" and "im zweiten Stock" alike, as "die 7. Danach" and "im 2. Stock". Once ordinals before a noun were read as such,
  two recordings that had passed failed with a number heard as an ordinal; VAD was not the cause (the same with and without). The reading
  closer to the transcript counts; key words stay exact.
- **What speech-to-text hears in the closing silence** (words that begin after the last sound) is kept apart and not
  compared; VAD is on. The manifest is written after each task, whole or not at all.
- **Dictation checks keep to their sentence**: its place among the task's sentences (failed ones too) and a hash of its
  text, so a clip that passes later moves no check, and a check of a sentence that changed is not shown.
- Deleting an exam task removes its dictations; the played mark leaves the browser once stored; the recording and clips go
  only to the page's own `fetch`; another tab that plays takes this one's Play button; a result stays when its audio is gone;
  a learner's `uhr`, `euro`, `mai` count; NFC; ordinals before a noun; Hören 4 items in the order the people speak, now an
  error; the exam player's turns in one status; a dictation request looks at its own task only.

## Tests added

- `spoken-german`, `voices`, `compare`, `make-audio`, `command`, `check-audio`: the pipeline with a fake speech tool.
  `exam-audio-postgres`: where the files go, a second import that changes nothing, failed and outdated audio left out, and
  that nobody but editors can read the rows.
- `rules`: the time of a listening task. `listening-postgres`: only tasks with audio, the deadline, playing once, nothing of
  the answers or transcript before checking, Hören 4, the transcript after checking, other accounts, audio by transcript.
- `routes` for listening and dictation, `listening-screen`, `begin-page-content`, `use-own-audio-policy`, `dictation-screen`,
  `check`, `dictation-postgres`, and more in `practise-page-content`, `results-page-content`, `today-page-content`, `plan`,
  `today-source-postgres`, `security-headers`, `privacy-page-content` and the account download.
- `scripts/exam-audio/test_loudness.py` (Python, with ffmpeg; no speech model): loudness of short and long clips, where the
  speech ends, words in the closing silence. Run it with the speech tool's Python.
- `tests/e2e/exam-listening.spec.ts` at 360 px: a task of each part in practice with the example's recordings, exam
  conditions with a reload while it plays, and a dictation. `private-hosts` knows the new pages.

## What can be learned

- **Speech-to-text writes digits.** Comparing it with a transcript that spells them out made good voices look bad (28% of the
  words different). Both sides read as said first, the difference was 3%.
- **A name is the one word speech-to-text can't get right**, and the one a learner must. So the check compares names by
  sound, and dictation compares them exactly.
- **A short clip and the check limit**: one wrong word in a sentence of eight is more than 5%. Clips are checked like
  recordings, so a short one can fail for one word; it is then left out of dictation rather than the limit loosened.
- **An unchanged file must be checked again against today's rules.** Keeping its old result kept files failed after the rule
  that would pass them was fixed.
- **A browser keeps the policy of the page it loaded**, also for the audio a later page plays.
- **Speech-to-text invents words in a pause** at the end of a recording (a subtitle credit it was trained on). Words that
  begin after the last sound are now set apart and kept, not compared.
- **One loudness pass is not enough for a clip of four seconds**: some came out 1.5 to 3.5 LU quieter than −18 LUFS. A gain
  from measuring, measured again on the MP3, brings every file to −18.0…−18.2.
- **A rule that reads the transcript also reads what was heard.** The ordinal rule was checked against every transcript
  (none read differently) but not against what speech-to-text writes, where it failed two good recordings.
- **Piper speaks a little differently each run**: a file that barely passed can fail when made again with the same voice,
  and a second try with another voice rescues some.
- **A server component can't call a function from a `'use client'` module**, even a plain one like `clockOf`. Unit tests in
  jsdom don't see it; the production build's server log did, in the end-to-end run.

## Known follow-ups

- Files of audio that is no longer used stay in the folder; nothing removes them yet.
- Audio has been made for every listening task of the private bundle; the files that failed both tries are not imported
  and wait for a person to listen and change the transcript (most are a number, a name or one word in a short clip).
- No voice sample has been marked as heard, of the example or the bundle: a person will listen to them.
