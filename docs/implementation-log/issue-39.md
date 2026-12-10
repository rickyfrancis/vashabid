# Issue 39 Implementation Log: the grammar path

## What was achieved

- **Ready topics** (spec #15, stories 99–101). With the grammar path on, each
  grammar topic is **ready**, **not yet** or **done**:
  - a learner's topic is ready once at least 10 sentences labelled with it
    (its own grammar examples and the word examples Wörter finds it in, #31)
    use only words in their vocabulary (known words count, retired words
    don't), and every topic it builds on is ready, and theirs in turn;
  - a visitor's topic is ready once its first batch is at most the current
    batch in their cookie (#35), its prerequisites ready the same way.
  - Every topic stays readable whatever its mark.
- **Sorting** (story 102): on a topic page with the grammar path on, its
  examples and exercises within the vocabulary come first; otherwise Wörter's
  order. Off, everything stays in Wörter's order.
- **Exercise results** (story 106): a signed-in learner's results are kept
  per exercise: the latest result (exact: right when every item is; model
  answer: answered) and every attempt. Answering again (try again, or the
  new **Start again** at the last exercise) replaces the latest result. Each
  exercise says how it went last time ("Last time: not right"). A visitor's
  results are not kept, and the player says so.
- **Done topics** (story 105): every exercise answered and at least 80% of
  the exact-graded ones right, or marked done by the learner (**Mark as
  done** / **Mark as not done** on the topic page). A topic without
  exercises is done only when marked.
- **The grammar list** marks each topic Ready, Not yet or Done (word and
  icon, not colour alone; a screen-reader prefix "On your grammar path"),
  with a note on what ready means. **The topic page** has a "Your grammar
  path" panel: the mark and why, "3 of 12 exercises answered · 2 of 10
  graded exercises right", and the toggle. English and Bangla.

## How it was implemented

- **Learning engine, files of its own** (#41 edits the engine in parallel):
  - `grammar-path-types.ts`: the ports. `GrammarIndexPort` (topic → first
    batch, prerequisites, labelled sentences as their linked word ids,
    exercises with their grading) extends the content index;
    `GrammarProgressPort` reads and writes results and done marks.
  - `grammar-path.ts`: `GrammarPathEngine` (`load(learnerState)`,
    `recordAttempt`, `setDoneMark`) and `GrammarPathState` (`isReady`,
    `isDone`, `isDoneByExercises`, `isMarkedDone`, `markOf`, `progressOf`,
    `resultOf`, `withinVocabularyFirst`, `readsSentence`), and
    `usesOnlyKnownWords(wordIds, isWithinVocabulary)`: the one "does this
    sentence use only known words" function #38 can reuse.
  - `engine.ts` gains one method, `LearnerState.isWithinVocabulary(wordId)`:
    in the vocabulary and not retired; for a visitor, a word of a batch up to
    their current batch.
  - `grammar-path-in-memory.ts` (tests), `grammar-path-repository.ts`
    (Payload): `PayloadGrammarIndex` is three plain queries (topics with
    their prerequisites; every published, active labelled example once, with
    its topics and `jsonb_path_query_array` of its token links' words;
    exercises). `CachedGrammarIndex` keeps it for 5 minutes per process
    (concurrent requests share one read; a failed read is not kept).
    `PayloadGrammarProgress` goes through the Local API as the learner and
    refuses any other learner id.
- **Collections**: `ExerciseResults` (learner, exercise, grading, correct,
  items right, items, answered at, and an `attempts` array with the same
  outcome fields) and `GrammarDoneMarks` (learner, topic, done). Unique index
  on learner + exercise / learner + topic. Owned like the vocabulary:
  `forceLearnerOwner` stamps the requester (an admin may file for someone
  else), reads and updates are scoped to `learner = me`, admins read all,
  only admins delete, and `learner` and the subject are repointed only by an
  admin. `removeLearnerData` deletes both before a user is deleted.
- **Keeping a result**: the player's `onResult` calls the server action
  `recordExerciseResult({ exerciseId, items })`; `GrammarProgressService`
  takes the learner from the session and the grading from the stored,
  published exercise (never from the browser), refuses an exact result
  without items, and keeps nothing for a visitor. `setGrammarTopicDone` is
  the toggle's form action (the topic named by its page's slug). Both
  revalidate `/(frontend)/[locale]/grammar` as a layout, so the page's
  progress and the list's marks update at once.
- **Pages**: `getGrammarPath()` (`grammar-path.server.ts`, per request) is
  null with the option off. `GrammarService.getBrowsePage(query, path)` puts
  a `mark` on each card; `getDetailPage(slug, options, path)` sorts the
  examples (`toGrammarTopicExamples` takes an `arrange` step after Wörter's
  order) and the exercises, and adds `grammarPath` (mark, ready, done by
  exercises, marked done, progress, last results).
- **Exercises have no token links**, so a topic page links them when it is
  read (with the grammar path on only): `exerciseText` (the prompt with each
  blank filled by its answer; a mark-words prompt as it is) through #24's
  token linker over one stored form lookup for all of the page's exercises
  (`exerciseWordsOf`). The stored form lookup moved from the token-links
  hook to `src/features/token-links/stored-form-lookup.ts`, shared by both.
- **Migration** `20261210_001411_issue_39_grammar_path`: the three tables,
  the enum, the unique indexes and the locked-documents links. The generated
  `down` dropped the locked-documents constraints after `DROP TABLE …
  CASCADE` had removed them (the #27 / #36 problem); reordered, and
  `migration-issue-39.test.ts` covers the order.

## Decisions

- **Unlinked tokens don't block a sentence**: a token without a word
  (names, numbers, punctuation, words Wörter lacks or the fixture leaves
  out) is not in the index at all. A token linked to an archived word does
  block it unless the word is in the vocabulary and not retired, so retired
  words never count towards readiness.
- **The hide option doesn't change readiness**: a sentence counts whether
  or not "hide vulgar and offensive words" hides it; readiness is about what
  the learner can read.
- **Prerequisites**: a prerequisite the index doesn't hold (unpublished or
  archived) is ignored; a topic inside a prerequisite cycle is never ready,
  and neither is anything that builds on it. **Wörter has no cycles**: in
  the snapshot every prerequisite of all 84 topics comes earlier in the
  learning order, and every topic has a first batch.
- **A visitor's topic without a first batch** is never ready (nothing says
  when it would be).
- **A visitor reads a word** of any batch up to their current batch (the
  current batch included, as Wörter's first batch counts it): this decides
  sorting for visitors.
- **Exercises, not items**: the 80% counts exercises, and an exact-graded
  exercise is right when every item in it is (`ExerciseResult.correct`).
  Model-answer exercises must be answered but are not in the 80%. The share
  is compared in integers (`right × 5 ≥ graded × 4`).
- **Attempt history as an array on the result**, not an append-only table:
  one document per learner and exercise holds the latest result and its
  history, so a topic's results are one read, and there is no second owned
  collection with its own access, cleanup and migration. A learner can
  rewrite their own history, which only concerns themselves.
- **Results are the browser's report**: the player grades in the browser,
  so a learner could post a "right" result for themselves. They can mark a
  topic done anyway; the server checks the exercise and its grading.
- **The plain view**: with the grammar path off there are no marks, no
  panel, no toggle and no sorting; a signed-in learner's results are still
  kept (silently), so turning the option on later loses nothing.
- **Sorting exercise sets**: sets stay whole (their exercises are practised
  together); sets whose exercises are all within the vocabulary come first,
  and within each set its exercises within the vocabulary first.
- **A done mark is a toggle**, not a delete: "not done" sets `done` false,
  so learners never need delete access. A topic done by its exercises shows
  no toggle (marking it would change nothing).
- **Caching**: the grammar index is the same for every learner and costs
  about a second on the full import, so it is cached per process for 5
  minutes; an editor's relabelling shows within that time. The learner's own
  vocabulary, results and marks are read on every request.

## Tests added or updated

- `learning/grammar-path.test.ts` (in-memory repositories, 21 tests): ready
  at 10 sentences, not at 9; known words count, retired don't; prerequisites
  transitively; an unknown prerequisite ignored; cycles (two topics, a
  self-loop); a visitor from the first batch with prerequisites and a missing
  first batch; `usesOnlyKnownWords` with unlinked tokens; a visitor reading
  up to their current batch; done at 80% (5 exercises with a model answer,
  12 of 15), not at 75%; an exercise right only when every item is; a retry
  replacing the latest result with every attempt kept; foreign results
  ignored; marked done and not done; no exercises; progress; a visitor never
  done; sorting; the mark.
- `learning/grammar-path-repository.test.ts`: the index's three queries and
  their mapping (a grammar example's own topic, a word linked twice);
  `CachedGrammarIndex` (one read per time to live, failed reads not kept);
  progress reads under the learner's access, a first attempt created
  without an owner, a retry updating the latest result and the attempts, a
  model answer, done marks, another learner refused.
- `learning/grammar-progress-service.test.ts`, `grammar-path-actions.test.ts`.
- `lib/payload/grammar-path-collections.test.ts` (both collections: no
  versions, fields, unique index, field and collection access, the owner
  stamp), `users-collection.test.ts` (deleting a user removes both),
  `migration-issue-39.test.ts`.
- `grammar/grammar-path-service.test.ts` (GrammarService seam with a real
  `GrammarPathState`): marks on the list; the plain list; examples and
  exercises sorted; the topic's standing; the plain topic page links no
  exercise.
- `grammar/exercises/exercise-words.test.ts`; component tests for the list
  marks (`browse-page-content`), the panel (`grammar-path-status`, Bangla
  too), the player (last results, start again, the notice, `onResult`) and
  the topic page (a learner's results kept, a visitor's not).
- E2E `grammar-path.spec.ts` on the seed fixture: a learner sees
  *personal-pronouns* turn ready after a vocabulary is seeded over REST in
  the test, *sein-haben* ready through it, *yes-no-questions* not yet (18
  readable sentences, but *present-regular* is not ready); does
  *personal-pronouns*' exercises (ten results seeded, two done on the page),
  a wrong answer kept across a reload, a retry that makes the topic done;
  marks *dative* done and not done; a visitor's marks from their first
  batch; the marks in Bangla; no marks without the option.
- **The fixture is enough**: with an 18-word vocabulary *personal-pronouns*
  reads 13 sentences; with an empty vocabulary no topic has a readable
  sentence (the fixture's topic words are all linked), so nothing is ready
  by accident. No fixture change was needed.

## Verification

- **Migration** with push off on a fresh database: main's migrations as
  batch 1, this one as batch 2, seed; a result and a done mark inserted;
  down (the three tables, the enum and the links go), up, seed (32 topics
  and 867 exercises untouched): all clean.
- **Grammar index at full scale** (synthetic: 132,577 examples, 223,000
  labels on 55,691 of them, 10 tokens each): the sentence query takes
  0.9–1.2 s in the shared container (1.1 s in its first, `DISTINCT`/`GROUP
  BY` form), hence the cache.
- **Checks** on a fresh database: `pnpm lint` clean; unit **203 files /
  2,050 tests passed**; `pnpm build` and `pnpm seed` passed; e2e against
  `pnpm start` with one worker: **216 passed**. Three earlier full runs, with
  the machine at a load average of 15–24, each failed one or two different
  tests outside the grammar path (a 5-second wait in `token-links`,
  `word-browse`, `word-examples`, `learning-options`); each passed 3 of 3
  when run alone.

## What can be learned

- `pnpm start` doesn't push the schema: after adding collections, a seed
  (or `pnpm dev`) must run once, or every signed-in page fails on the
  locked-documents query that names the new tables.
- A sentence index over JSON token links is cheap to read but not to
  aggregate: `DISTINCT` and `GROUP BY` over 55,000 rows cost more than the
  JSON extraction itself.

## Known follow-ups

- The progress view's ready and done counts (#40); comprehensible input
  (#38) can use `usesOnlyKnownWords` and `isWithinVocabulary`.
- A published exercise that the player cannot play (a draft saved without
  validation, then published) still counts towards the done rule, so such a
  topic can be done only by marking it.
- Exercises have no stored token links; linking them at import (like
  examples) would remove the per-page lookup.
- The grammar index cache is per process (5 minutes); an import could clear
  it, if a shorter delay matters.
