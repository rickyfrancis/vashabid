# Listening audio is made once, on our own computer, with Piper

Every listening task needs a recording, and there are about 70 of them, some 50 minutes in all. We decided that a command
(`pnpm exam:audio`) makes them once, before a release, with the speech model Piper on a developer's computer, and that they
come in with the exam bundle as files. Nothing is sent to an outside service, nothing costs per listen, and a learner hears
the same file every time, so a recording can be checked once and trusted afterwards.

- **Piper** (`OHF-Voice/piper1-gpl`, code GPL-3.0) runs as a separate Python tool (`scripts/exam-audio/speak.py`). It is not
  part of the site, which only serves the files it made, so its licence does not reach the site.
- **Only voices whose licence allows commercial use**: *thorsten* (high) and *kerstin* (medium), both CC0-1.0 by their model
  cards. Each comes as it is and a little lower and higher in pitch and speed, so that two speakers of one task never
  share a voice. Seniors and teenagers speak with these adult voices, as the maintainer decided; for a child there is no voice,
  and the command says so instead of choosing another one. *pavoque* is non-commercial (CC BY-NC-SA). The M-AILABS voices
  (*eva_k*, *karlsson*, *ramona*) name no licence on their card. The 236 voices of *mls* (CC BY 4.0) were 15 to 25 % less
  intelligible to speech-to-text than *thorsten* and *kerstin* (3 %), so they would fail the check.
- **Every file is checked twice.** Speech-to-text (faster-whisper, German, large-v3-turbo) transcribes it again; at most 5 % of
  the words may differ (a setting), and every number, time, date, price and name must be there exactly. Since speech-to-text
  can hide a word said wrongly, a person listens to a sample of every voice and to every file that failed, and the manifest
  records what they heard.
- **Made again only when something changes**: the transcript, the voices, the model or the settings. The manifest holds a
  hash of each, and the checker refuses audio that was made from an older transcript.

## Considered Options

- Coqui XTTS-v2: more natural speech, but its model licence allows no commercial use.
- Chatterbox Multilingual: MIT and natural, but the repository is archived and every file carries a watermark.
- Speech from a cloud service at each listen: costs per listen, sends the texts out, and a recording could change unnoticed.
- Piper, once, on our own computer (chosen): flatter speech and few voices, which pitch and speed widen.

## Addendum: study letters (#197)

The sentences of study letters (#192) are made the same way: one recording a sentence, in one voice for the whole letter (one
of the two voices as they are; a clip that fails its check is made once more with another variant of the same voice), checked
back with speech-to-text against the sentence and kept in the same manifest. A clip is made again when what it is made from
changes: the sentence, the voice, the speech model, the settings or how the text is read aloud. They are served to accounts
with the exam feature, `private, no-store`, and a learner may play them as often as they like.
