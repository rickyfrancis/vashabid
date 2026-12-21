# Issue 197: audio for study letters

## Achieved

- `pnpm exam:audio` makes and checks one recording for every sentence of each study letter, one voice a letter, and writes
  the file names into the letters.
- The checker errs on a recording that was not made for its sentence, was made from an older text, or is missing or changed.
- The exam import stores the recordings; the site serves them to accounts with the exam feature only.
- A player component: a button for every sentence and "Read the letter".

## How

- The manifest got an optional `study` section; a bundle without study letters keeps the manifest it had.
- File names are written into the letters by editing the JSON text in place (`study-file.ts`): parsing and writing the file
  again would have reformatted what the author wrote.
- No migration: `audio` was already a field of a sentence. The stored name carries a hash of the sentence, so the reader
  drops a recording whose sentence was changed since.
- A sentence's `<audio>` asks by address, so the route answers byte ranges, which Safari needs.
- The study letter page joins the pages whose content security policy allows the site's own audio.

## Tests

- `study-audio.test.ts` (pipeline and checker, fake speech tool), `command.test.ts`, `exam-audio-postgres.test.ts`
  (import and reader), `audio-route.test.ts`, `security-headers.test.ts`, `study-audio.test.tsx` (player).

## To learn

- A stored file name that says what it was made from saves a column, and a migration.

## Follow-ups

- The example study letter has no recordings: they need the speech tool (`docs/exam-audio.md`).
- Old recordings stay in the `exam-audio` folder after they are replaced, as the listening ones do.
