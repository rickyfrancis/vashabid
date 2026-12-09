# Issue 32 Implementation Log: exercise player

## What was achieved

- **Learners can practise grammar.** Every grammar topic with exercises has an
  exercise player on its page, after the explanations, examples and common
  mistakes. It plays the topic's exercises one at a time, set by set in
  order ("Set 2 of 3 · Exercise 1 of 2"), with previous and next.
- **Four exercise types**: fill-in (one input per blank, a word bank where
  Wörter has one), multiple choice (a radio group), drag text (drag the given
  words into the blanks, or choose a word and then its blank: keyboard and
  touch) and mark words (every word of the text is a toggle).
- **Exact grading** trims the answer and compares it as written (capital
  letters and umlauts count) with the answer and the alternatives Wörter lists
  (`schick` or `schicke`). Each blank, the choice, or each word is marked
  right or not; a wrong blank shows its answer. A hint is shown on request.
- **Model-answer exercises** (Wörter's 108 open rewrites) take free text and
  then show the model answer to compare, without a grade.
- **Wörter's 1,642 exercises are imported** into a new **Grammar Exercises**
  collection, editable in the admin: answers and their alternatives and the
  options are rows, no JSON by hand. A save that would make an exercise
  unplayable is refused with the reason.
- **No per-learner results yet.** The player hands each result
  (`ExerciseResult`: exact with each item right or not, or model answer) to an
  `onResult` callback for the grammar path (#39) to keep.
- **The seed fixture has the exercises of its 32 topics**: 867, every type and
  both gradings.

## How it was implemented

- **One shared model** (`src/features/grammar/exercises/model.ts`, pure, runs
  in the browser too): the types and gradings, the prompt as text and
  numbered blanks (three underscores or more), a mark-words prompt as numbered
  words, and `exerciseProblems`, which prepare (stops), the collection (refuses
  the save) and the view model (leaves the exercise out) all use.
- **prepare** (`prepare-grammar-exercises.ts`): one query on
  `grammar_exercises` (only the fields the issue lists: source, license,
  author, link and source id stay in Wörter). Import key: set id + position
  (`cas_03_01_fib:0`). A topic's sets come in Wörter's order (by their first
  row), each by position, and `order` is the place among the topic's
  exercises. Answers: one row per blank, alternatives split from Wörter's
  `a|b`; a multiple choice is one row (Wörter lists several right options for
  three exercises: the first is the answer, the others alternatives). An
  unknown type or grading, an unplayable exercise (a model answer on anything
  but a fill-in included: Wörter has them only on fill-ins, and the player
  grades the other types exactly) or an unknown topic stops
  prepare. Empty options (Wörter has 21, word banks ending in `""`) are left
  out. With a grammar subset only the kept topics' exercises come along.
- **load** (`grammar-exercises.ts`): an `ImportedCollection` loaded by
  `loadImportedCollection` after the grammar topics; the topic is written and
  fingerprinted as the topic's stored id. Array rows are read back without
  their ids. After merging #61 the fingerprint records its fields like every
  collection's; this collection is new, so it declares no earlier field sets.
- **Collection** (`collections/GrammarExercises.ts`): topic, set, order, type,
  grading, instructions, prompt, answers (each with alternatives), options,
  hint, CEFR level (optional: Wörter has one for 95 exercises), lifecycle,
  read-only import key and the bookkeeping; drafts and versions; anyone reads
  active published exercises. The answers field runs Payload's array checks,
  then `exerciseProblems`.
- **Read side**: `GrammarExerciseRepository.findPublishedByTopicID` (selects
  only what the player needs) → `toGrammarExerciseSets` (sorted, grouped by
  set, accepted answers as lists) → `exerciseSets` on the topic's detail view
  model, loaded alongside the other relations in `GrammarService`.
- **Player** (client components, one per type, in their own files; the page
  stays a server component): `ExerciseFrame` holds what the types share
  (instructions, hint, check or show-the-model, try again, a live region that
  announces the result). German text is marked `lang="de"`. Moving to another
  exercise moves focus to its progress line. Once checked, an exercise's
  answers stay as checked (a fill-in's inputs are read-only, the other types'
  controls disabled) until try again, so the verdict is always for what is
  shown. UI text in English and Bangla
  (`ExercisePlayer` messages).
- **Mark words**: Wörter lists the words to mark in the prompt's order but not
  where they are, and some occur more often than they are listed
  (*geht ins Bad* and *geht … los*). Grading takes the alignment of the list
  to the prompt's words that keeps most of the learner's marks: a word in a
  place the order rules out is wrong, and where the order cannot tell two
  places apart, either counts. Each word to mark is any of its accepted
  words (the answer or an alternative), in its place in that order.

## Tests added or updated

- `prepare-grammar-exercises.test.ts` (tiny Wörter database with the real
  `grammar_exercises` columns, `test-support/worter-grammar-exercises.ts`):
  fields and import key, alternatives, set order and positions, every type and
  grading, no attribution, unknown type and grading, unplayable exercises,
  unknown topic, the fixture subset, the manifest count, empty options.
- `load-grammar-exercises.test.ts`: first import (published, linked to its
  topic, rows), repeat untouched, rows with ids are not an edit, unedited
  change updated, edited → conflict, dropped → archived, a subset archives
  nothing, recorded fingerprint fields.
- `grammar-exercises-collection.test.ts`: fields, rows for answers,
  alternatives and options, the save refused when unplayable, read-only import
  key, bookkeeping, access, edited flag.
- `seedFixtureWords.test.ts`: the fixture's exercises, every type, linked;
  the repeat seed leaves them untouched.
- Component tests: `fill-in-exercise`, `multiple-choice-exercise`,
  `drag-text-exercise`, `mark-words-exercise`, `exercise-player`; grammar
  `view-model`, `repository`, `service` and `detail-page-content` (the player
  is there only for a topic with exercises).
- `bundle-files.test.ts` lists the new bundle file.
- E2E `exercise-player.spec.ts` on the seed fixture: a fill-in's listed
  alternative accepted and a wrong case rejected, a multiple choice, a model
  answer, a drag text with the mouse and the keyboard across sets, a mark-words
  exercise, the Bangla UI.

## Verification

- **Full import** of the Wörter snapshot (over the seeded fixture, migrated
  database): 27 min 41 s wall, 27 min 30 s of it the load. Grammar exercises:
  1,642 in the bundle, 1,642 loaded, 775 created, 867 untouched (the
  fixture's), none updated, archived or in conflict. Alongside: words 15,033
  (14,928 created), batches 151, grammar topics 84 (52 created), gender rules
  30, milestones 1, and the 12 explanation warnings the topics already had.
- **Re-import of the same bundle**: everything untouched (gender rules 30,
  words 15,033, batches 151, grammar topics 84, grammar exercises 1,642,
  milestones 1) in 29.9 s (32.7 s wall).
- **Seed fixture** regenerated: 867 exercises of its 32 topics, every type and
  both gradings. A second seed leaves all 867 untouched.
- **Migration** `20261209_161118_issue_32_grammar_exercises`, generated last
  on top of #29's (before that on #61's, #35's and #23's; the down step's hand edits
  re-applied each time, `migration-issue-32.test.ts` red on the generated one),
  was checked on a recreated database: main's migrations as batch 1 and this
  one as batch 2, then seed (867 exercises), down (the exercises table and
  their import links go; runs, words and topics stay), up and seed again
  (words and topics untouched, 867 exercises created).
- **Checks**, on the final commit (after the round 1 fixes): `pnpm lint`
  clean; `pnpm test:unit` 137 files, 1,557 tests passed; `pnpm build` and
  `pnpm seed` (105 words, 32 topics, 867 exercises) passed; e2e against
  `pnpm start` with one worker: 156 passed, the 6 of
  `exercise-player.spec.ts` among them.
- **Pages checked in Playwright**: `/en/grammar/imperative` (fill-in, word
  bank, alternative accepted, wrong case rejected), `/en/grammar/nominative`
  (multiple choice), `/en/grammar/verb-second` (model answer),
  `/en/grammar/genitive` (drag text with the mouse and the keyboard, set 2 of
  3), `/en/grammar/separable-verbs` (mark words, the last exercise),
  `/bn/grammar/imperative` (Bangla UI).

## Round 1 review fixes

- **A fill-in stayed editable after Check**: changing a checked answer kept
  the old verdict. Its inputs are now read-only until try again (component
  test, and the e2e checks the checked blank is not editable).
- **Mark words ignored alternatives**: the alignment used only the first
  accepted word. It now matches each word to mark against all its accepted
  words, order kept (component tests for an alternative and for an accepted
  word out of order).
- **A model answer was allowed on types the player grades exactly**: Wörter
  has model answers only on fill-ins, so `exerciseProblems` now refuses a
  model answer on any other type; prepare stops, the collection refuses the
  save and the view model leaves it out (prepare and collection tests).

## What can be learned

- The fake Payload accepts what Postgres refuses: an empty option row passed
  every unit test and failed the first real seed. Seeding on Postgres early
  found it.
- "The answers in the prompt's order" is not a position: the first occurrence
  is the wrong one in a test sentence as simple as Wörter's own. When the
  data says less than the UI needs, grade by what the data does say.
- A test that passes at once deserves a second look: two did here because the
  data happened not to tell the cases apart.
- Each control that a verdict refers to has to hold still while the verdict
  is shown; three types did, the one with free text did not.
- A field that allows a value has to mean something for every type it
  allows: `grading` was free on all four types but only the fill-in honoured
  it.

## Known follow-ups

- Per-learner results and the topic done rule are #39's: it can persist
  `ExerciseResult` from `onResult`.
- Exercises within the learner's vocabulary first (spec story 102) needs the
  learning engine.
- Wörter's instructions are in English or German as the sources wrote them;
  they have no Bangla.
