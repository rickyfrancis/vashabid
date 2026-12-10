# Issue 38 Implementation Log: comprehensible input

## What was achieved

- **Sentences judged against what the learner knows** (spec #15, stories
  94–98). With comprehensible input on, a learner's sentences are judged
  against their vocabulary (every learning stage, known words included); a
  visitor's against batches 1 to the current batch they set.
- **The word page** lists its examples with **comprehensible sentences**
  first, then by the number of unknown words, ties in Wörter's order. Each
  example says "Comprehensible" or "2 unknown words"; the page's word is
  highlighted as the new word and every unknown word is underlined with
  dots, both also said in words for screen readers ("Hause (unknown
  word)"). A note above the list says so. The news sentences ("Seen in the
  news") are sorted and marked the same way; one without token links keeps
  its place, unmarked. Hidden examples stay hidden.
- **The reading page** sorts a batch's reading sentences the same way: a
  sentence is comprehensible when at most one distinct word is unknown and
  that word is a list word, which is then the new word, highlighted.
- **Read marks**: a learner marks any reading sentence read with a **Read**
  toggle button (`aria-pressed`, described by its sentence), whether the
  option is on or off; a visitor sees "Sign in to mark sentences as read"
  instead. With the option on, read sentences sort after the unread ones of
  their group (comprehensible or not), and the page says "12 of 100
  sentences read". Marks persist, one per learner and sentence; a double
  click keeps one; a failed save says so and keeps the old state; a learner
  whose session ended is asked to sign in.
- **With the option off**, nothing changes: Wörter's order, no marks, and
  the word page's `<main>` HTML is byte for byte what main renders (React's
  generated ids aside), for no cookie and for a cookie with every other
  option on.
- English and Bangla; the learning options page's description now says
  that the new word is highlighted and unknown words are marked.

## How it was implemented

- **`src/features/learning/comprehensible.ts`** (pure, no I/O):
  `judgeSentence(tokenLinks, knownWordIds, learntWord)` →
  `{ comprehensible, newWordTokens, unknownTokens, unknownWords }`, and
  `sortSentences` (comprehensible first; within a group unread before read,
  then by unknown words; stable; a sentence that cannot be judged keeps its
  index and the others are sorted around it).
  - A token linked to a known word is known; every other word token is
    unknown, one linked to no list word too. #24's linker makes tokens of
    letters only, so numbers and punctuation are no tokens at all; it has no
    name recogniser, so a name (*Tom*) is an unlinked token and unknown.
  - `unknownWords` counts a linked word once however often it occurs, and
    each unlinked token as a word of its own.
  - With `learntWord = null` (a reading sentence), a sentence whose unknown
    tokens are all one list word is judged again with that word as the one
    being learnt.
- **`LearnerState.knownWordIds()`** in `engine.ts` (the one engine change):
  the ids `isWithinVocabulary` (#39) counts, as a set, built once per state.
  **`getKnownWordIds`** (`comprehensible.server.ts`, React `cache`): null
  when the option is off, without reading anything; otherwise the learner's
  (from `getLearnerState`) or a visitor's (the content index loaded as
  `getGrammarPath` does).
- **Segments carry marks**: `sentenceSegments` takes an optional
  `SentenceMarks` (token starts of the new word and of unknown words) and
  gives a marked segment `mark: 'new-word' | 'unknown'`; an unknown token
  with no page becomes a segment of its own. Without marks the function is
  unchanged. `LinkedSentence` renders `data-mark`, the mark's styles and a
  visually hidden label (`MarkLabel`); without a mark it renders exactly
  what it did. `comprehension.tsx` holds the mark styles, the badge and the
  note, shared by both pages.
- **Word page**: `toExamplesViewModel(…, knownWords)` judges each shown
  example with the page's word as the one being learnt and sorts examples
  and news apart. `WordService.getDetailPage(slug, options, knownWords)`,
  `getWordDetail(slug, hide, knownWords)`; the page and its metadata pass
  the same arguments, so a request still reads the word once.
- **Reading page**: `toReadingSentences(…, { knownWords, readIds })` (the
  function #34 left for this) judges, marks, sorts and counts.
  `ReadingService.getReadingPage(param, options, { knownWords, findRead })`
  reads the batch's read marks in one query, alongside the linked words.
- **Read Marks** (`collections/ReadMarks.ts`): learner (stamped from the
  request by #39's `forceLearnerOwner`), sentence (a reading-pool
  relationship), timestamps; unique index on learner and sentence. Access
  as done marks: a learner reads their own; only admins write through the
  API. Deleted with the learner (`removeLearnerData`).
  - `read-marks.ts`: the port, `ReadMarkService.setRead` (`visitor`,
    `error` for an id that is not a published, active reading sentence,
    `read`, `unread`) and an in-memory adapter.
  - `read-marks-repository.ts`: `PayloadReadMarks` refuses any other
    learner; reads under the learner's own access; marks read with one
    `INSERT … ON CONFLICT ("learner_id", "sentence_id") DO NOTHING`, unread
    by deleting the learner's own row.
  - `read-marks-actions.ts`: `setSentenceRead` takes the learner from the
    session, never the form; a failure is `error`; a save revalidates the
    reading pages. `read-toggle.tsx` disables the button while a save is in
    flight and shows the new state once the server kept it.
- **Migration** `20261210_105005_issue_38_read_marks`: the table, its
  indexes and the locked-documents link. The generated `down` dropped the
  locked-documents constraint after `DROP TABLE … CASCADE` had removed it
  (the #27 / #36 / #39 problem); reordered, covered by
  `migration-issue-38.test.ts`.

## Rendering before and after

- **Before**: the word page and the reading page are dynamic (`ƒ`, server
  rendered on demand), as they read the learning options cookie and the
  session. Nothing is cached between requests beyond Payload's own reads.
- **After**: still dynamic. With the option off, the only new work is
  `getKnownWordIds` returning null after the already cached
  `getLearningSetup`, so an option-off visitor gets the same page at the
  same cost. With it on, one cached read per request of the known words:
  for a learner the learner state `getLearnerState` already loads (shared
  with the vocabulary controls and the grammar path), for a visitor the
  content index (one SQL query plus the labelled words).
- **Measured** on the seed fixture with `pnpm start` (median of five, after
  two warm-up requests): *sein* (17 examples) 72 ms with no cookie (main:
  77 ms), 79 ms option off (main: 68 ms), **80 ms for a visitor with the
  option on, 99 ms for a learner with it on**; *gehen* 94 / 89 / 102 /
  109 ms. The machine was shared with two other workers, so a few ms are
  noise. On the full import a visitor's content index is ~15,000 rows (one
  SQL query, milliseconds, per #41's notes); not measured here.

## Decisions

- **Retired words don't count as known**: #41 keeps them in the vocabulary
  for their review history, but they count for no coverage or batch
  progress, and the sentences that once linked to them link to their
  successor after the import. `isWithinVocabulary` (#39) already says so;
  `knownWordIds` reuses it.
- **Unlinked word tokens are unknown** (the brief), names included, as #24
  cannot tell names apart. #39's grammar path lets them pass; comprehensible
  input does not, because a sentence with *Tom* in it has a word the
  learner may not read. So a sentence with a name is never comprehensible.
- **The reading page's new word must be a list word**: a lone unknown token
  with no word page cannot be learnt from the sentence, so it does not make
  the sentence comprehensible.
- **Group for read marks = comprehensible or not**: read sentences sort
  after the unread ones of their group, and only then by unknown words.
- **Read count**: of the sentences shown (hidden ones left out), shown only
  with the option on, as the brief says; the toggles show either way.
- **News sentences** are sorted and marked within their own section.
- **The toggle's name stays "Read"** and `aria-pressed` carries the state,
  described by its sentence, so a screen reader hears "Read, toggle
  button, pressed" with the sentence.
- **The visitor's sign-in prompt** is one line under the page header, not
  one per sentence.
- **Read marks reuse the grammar progress access functions** (own or
  admin to read; admin only to write), as exercise results and done marks.

## Tests added or updated

- `src/features/learning/comprehensible.test.ts` (11): the judge on a word
  page and on a reading sentence; sorting, read marks, unjudged sentences.
- `src/features/learning/known-words.test.ts` (3): a learner's known words
  (every stage, known words), retired words left out, a visitor's batches.
- `src/features/words/examples-comprehensible.test.ts` (5) and
  `comprehensible-marks.test.tsx` (4): order, marks, hidden, news, option
  off; badges, labels, Bangla.
- `src/features/reading/comprehensible-reading.test.ts` (5),
  `reading-comprehensible-content.test.tsx` (6), `read-marks.test.ts` (4),
  `read-marks-repository.test.ts` (5), `read-marks-actions.test.ts` (4).
- `src/lib/payload/read-marks-collection.test.ts` (5),
  `migration-issue-38.test.ts` (2); `users-collection.test.ts` (the learner
  delete removes read marks); `reading-page-content.test.tsx` (the view
  model's new fields).
- E2E `tests/e2e/comprehensible-input.spec.ts` (5): a visitor at batch 3 on
  *der Mann* (sorted, marked; *Ist sie ein Mann und er eine Frau?*
  comprehensible, as *Frau* is batch 2), the same at batch 1 (*Frau* marked
  unknown), option off (Wörter's order, no marks, the same HTML as no
  options), a learner marks a reading sentence read (double click, reload,
  one row, no API write, unread again), a visitor's sign-in prompt.

## Verification

- **Checks** on a recreated database (main had nothing new to merge):
  `pnpm lint` clean; `pnpm test:unit` **235 files / 2,239 tests passed**;
  `pnpm build` and `pnpm seed` passed; `pnpm test:e2e --workers=1` against
  `pnpm start`: **228 passed** (4.5 min).
- The option-off HTML of *sein*, *gehen* and
*kommen* was compared with a build of main before the change: `<main>`
identical with and without a cookie. The migration ran on a fresh database
with push off as its own batch after main's, a mark inserted (a second
insert of the same pair did nothing), down (the table and the link gone,
the reading pool kept), up and seed.

## What can be learned

- A sentence's text is no longer its visible text once marks add hidden
  labels: tests that find a sentence by text must allow for them.
- The fixture's only sentence that batches 2–3 make comprehensible on a
  batch-1 word is a news sentence, so the e2e checks the news section.

## Known follow-ups

- The reading page takes about 0.9 s on the fixture with 100 sentences,
  whatever the options (the option-off path adds two cached calls); worth a
  look on its own.
- Grammar topics with done marks (#39) have the shape round 1 fixed here
  for reading sentences: deleting a marked topic would fail on the foreign
  key.
- #40 can read the read marks for its progress view.

## Round 1 fixes (Codex review)

1. **Deleting a read-marked reading sentence failed.** `read_marks.sentence_id`
   is `NOT NULL` with `ON DELETE SET NULL`, so Postgres refused an editor's
   delete once anyone had marked the sentence read (500, not-null
   violation, seen in the new e2e before the fix). Reading Pool now has a
   `beforeDelete` hook, `removeSentenceReadMarks`
   (`collections/hooks/read-marks.ts`), that deletes the sentence's read
   marks through the Local API with the request's `req`, so they share the
   delete's transaction, as `removeLearnerData` does for a learner. No
   schema change, so the migration stays as it is.
   - Tests: `read-marks-collection.test.ts` (+1: the hook is registered and
     deletes the sentence's marks with `req`); e2e
     `comprehensible-input.spec.ts` (+1: an admin creates a sentence in
     batch 99, a learner marks it read on its reading page, the admin's
     delete returns 200 and no mark is left).   - Checks on a recreated database (main had nothing new): `pnpm lint`
     clean; unit **235 files / 2,240 tests passed**; `pnpm build` and
     `pnpm seed` passed; e2e against `pnpm start` with one worker: **229
     passed**.
