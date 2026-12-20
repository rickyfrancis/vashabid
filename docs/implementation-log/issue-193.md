# Issue 193 Implementation Log: study letters and strategy pages, content format, checker and import

Part of the study letters (spec #192). One migration (generated last). No learner page: the study pages issue builds it on
the reader below.

## What was achieved

- The glossary names **Study letter** and **Strategy page**, and narrows **Model letter** to the answer shown after
  writing.
- The exam bundle has two new folders, both optional: `study/<key>.json` (a study letter: situation, the four points,
  greeting, opening, four sections each with its B1 sentences, an A2 version and why B1, closing, sign-off, signature, the
  four criteria, a phrase table; every sentence in German, English and Bangla, with optional exam-phrase links, variants
  and audio) and `strategy/<part>.<language>.md` (front matter and a small Markdown body). `docs/exam-bundle.md` documents
  both with the invented example, and a test keeps the document equal to the example files.
- `pnpm exam:check` checks them: strict schema, four sections in point order, sentence counts, unique sentence ids, phrase
  and variant texts that stand in their sentence, phrase keys that exist among the bundle's exam phrases, variant options
  that differ, phrase table ids that exist, unique `order`, 90 to 150 words (a warning outside 100 to 140), a situation that
  repeats a Schreiben task's or another letter's (warning), words off the exam word list (warning, only with
  `--list <file>`), and for strategy pages the allowed part and language, one page per part and language, and Markdown
  limited to `##` headings, paragraphs, lists, bold and italic. A bundle without the folders passes unchanged.
- `pnpm import:exam` brings both in by the rules of the Wörter import (fingerprint, edited documents kept, removed items
  retired) into two collections, `exam-study-letters` and `exam-strategy-pages`, read through the API only by admins and
  editors, with versions. The seed imports the example along with the example exam bundle.
- The reader (`src/features/exam/study.ts`, server only): `studyLetters`, `studyLetterView` (the letter plus the exam
  phrases its sentences link to) and `strategyPage` (English where a language has none).

## How it was implemented

- Followed the exam-phrases pattern end to end: `study-schema.ts` (zod schema and the rules one field cannot show),
  `bundle.ts` (reading, cross-file rules), `warnings.ts` (`studyWarnings`, reusing the duplicate normaliser and word
  counter), `imported-exam.ts` (`ImportedCollection` for both), the two collections and `load.ts`.
- A letter's structured parts are JSON fields, so an editor sees them as written and can fix a typo; the four points are
  rows like a task's. A published save in the admin must still read as a valid letter (or page): `hooks/exam-study.ts`.
- The shared types of lanes #194 and #195 are in `study-types.ts`, re-exported by `study.ts`.

## Tests added

- `study-schema.test.ts`: every rule of the letter and page format, and the document equal to the example files.
- `bundle.test.ts`, `commands.test.ts`: reading, cross-file rules, warnings, `--list`.
- `exam-import-postgres.test.ts`: create, update, untouched, retire and come back, edited kept and conflict, a bundle
  without the folders, API access.
- `study-postgres.test.ts`: the reader (published, active, order, phrases, English fallback).
- The existing API-access and editor-draft tests cover the two collections too.

## What can be learned

- A study letter links to exam phrases, so a bundle without `phrases/` can no longer hold the example's letter: tests that
  drop the phrases drop the letter with them.
- The exam word list holds lemmas, so the off-list warning shows inflected forms as well. It is a warning for that reason
  and only runs when a list is given.

## Known follow-ups

- The studied marks, the pages, the messages and the generator belong to #194 and #195.
