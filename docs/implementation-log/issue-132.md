# Issue 132 Implementation Log: exam tasks, their import, checker and scoring

## What was achieved

- **Exam tasks for every part of the DTZ** (*Hören*, *Lesen*, *Schreiben*, *Sprechen*) are content that editors read and
  correct in the admin area, and whole practice exams (exam forms) are made of them.
- **The tasks stay out of this public repository.** They come from a private folder, the exam bundle, with
  `pnpm import:exam <folder>`. The repository has the format (`docs/exam-bundle.md`) and a small invented example.
- **`pnpm exam:check <folder>` finds mistakes before the import**, without a database, and names the file and the field.
- **The import can be repeated**: unchanged tasks stay untouched, changed ones are updated, edited ones kept and reported,
  missing ones retired. A folder with errors imports nothing.
- **Right answers, explanations and transcripts stay on the server** unless the code asks for them: learners can't read the
  collections through the API, and the normal reader returns a type without them.
- **The official points and levels are one pure module**, with the overall result in force since 1 November 2026.

## How it was implemented

See "Exam content" in `docs/architecture.md`, ADR 0008 and the glossary's "Exam practice". In short:

- `src/lib/exam-import`: schema, checker, import, commands, example. `src/features/exam`: parts, scoring, readers.
- **No second import engine.** The import goes through the Wörter import's `loadImportedCollection`. What had to change
  there: the types take the two exam collections too (`imported-slugs.ts`), and the conflict view says where the values
  come from. The exam import has no import run; the command prints what it did.
- **A stored task reads back as its file.** One function does it, and three things use it: the fingerprint, the import
  conflict, and the check when an admin publishes a correction.
- **A photo is recognised by a hash** of its file, description and credit, kept in the file name. A new credit in the folder
  is a new image; an editor's correction on the stored image stays.

## Tests added

- `schema.test.ts`, `bundle.test.ts`, `commands.test.ts`: the format, every finding of the checker, the commands. The
  document's examples are the files of the example bundle.
- `scoring.test.ts`: every boundary and all 27 combinations of three levels in three areas.
- `exam-import-postgres.test.ts` (real Postgres): twice, changed, edited with a conflict that an editor takes, retired and
  back, broken folder, stopped half-way, the seed.
- `exam-postgres.test.ts` (real Postgres): REST and GraphQL as visitor, learner, editor and admin; the readers; that no
  hidden text of the example is in what the normal reader returns.
- `migration-issue-132.test.ts`: up, down with content, up again.
- `tests/e2e/exam-tasks.spec.ts`: the API in the running app, and an editor's correction in the admin area.

## What can be learned

- **An array field called `texts` breaks a collection with drafts.** Payload keeps the table name `<collection>_texts` for
  text fields with several values. Reading then fails deep inside Drizzle with "reading 'referencedTable'". The field has a
  table name of its own now.
- **A test that imports a module which loads the Payload config runs on the wrong database.** The config takes
  `DATABASE_URL` as it finds it, and `realPayload` sets it later. Such a module must be imported after it.
- **The generated `down` fails** when a table goes with `CASCADE` before its constraints, as in #87, #97 and #107. It also
  can't go back while a row uses a value the enum loses.

- **A check that skips what it can't read hides a loss.** The checker passed over links in the folder, and the import would
  have retired their tasks. It reports them now.
- **"Archived" on a document with a draft means only the draft.** The published version stays with learners. The import now
  asks afterwards which documents are still published, instead of believing its own count.

## Known follow-ups

- Audio for *Hören*, learner pages, timers and attempts come with later slices.
- Whoever calls `ExamService` decides who may ask. A page must not hand on `getTaskWithAnswers` before the learner has
  answered.
- Photos are `media`, which everyone can read through the API, with their description.
- The seed's exam form is an excerpt, so `getForm(99)` is `incomplete`. Tests of a whole exam make one with
  `bundleCopy().addWholeForm()`.
- The rule for the overall result A2 is the exam handbook's; § 10 IntTestV only regulates B1.
