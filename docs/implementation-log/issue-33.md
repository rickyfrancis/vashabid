# Issue 33 Implementation Log: mistakes, confusable words, learner errors and false friends

## What was achieved

- **Learners see the traps.** Three new imported collections, each taking
  part in the re-import rules like every other (import key, fingerprint over
  the imported fields, edited documents, import conflicts, archiving),
  published as reviewed (ADR 0005):
  - **Grammar Mistakes**: Wörter's 1,262 `grammar_mistakes`, keyed by
    Wörter's id, with the right and confused words of
    `grammar_mistake_words` (176 rows on 101 mistakes) as two relationship
    lists.
  - **Learner Errors**: one document per error type (11), with its figures
    for each CEFR level (66 rows) and its real learner sentences (194).
  - **False Friends**: Wörter's 88 `false_friends`, keyed by the German word,
    72 linked to their list word.
- **A grammar topic page shows its common mistakes and real learner
  errors.** *Common mistakes*: the topic's learner-relevant mistakes (513
  have a topic), each with the wrong sentence, its wrong part underlined with
  a wavy line and named for screen readers (not colour alone), what is right
  instead, the correct example where Wörter has one and the English message.
  *Real learner errors*: the learner sentences labelled with the topic (156
  have one), by CEFR level, each corrected and with its error type's rate at
  that level ("Wrong ending: 2.58 per 100 words at B1").
- **Confusable words.** Every word page lists the mistakes in which the word
  is a right or confused word (all 101, the 6 not learner-relevant included:
  they are about this word), grouped by the other word, linked to its page,
  each with its English explanation, and the mistakes naming no other word
  after them. *schön* shows "*schön* or *schon*?" (mistakes 109–111) and links
  to *schon*, whose page links back.
- **The false friends page** (`/[locale]/false-friends`, linked from the word
  list) lists all 88 in German alphabetical order: what each means and doesn't
  mean, the German for the English look-alike, an example, and the German
  word linked to its word page where it is a list word.
- English and Bangla UI; German is marked `lang="de"`, English messages
  `lang="en"`.

## How it was implemented

- **Prepare** (one module per collection, registered with one line each in
  `bundle.ts`, `prepare.ts` and `load.ts`):
  - `grammar-mistakes.ts` (`readGrammarMistakes`): every column the brief
    names; words by their import key (lemma and part of speech), in Wörter's
    row order, without repeats; topics by Wörter's topic id. An unknown source
    or relevance, a topic or word Wörter doesn't have, stops prepare. A link
    is kept only if it is https: the one `http://www.spiegel.de/…` link is
    left out. `selectGrammarMistakes`: a full bundle holds all of them; a
    subset (the seed fixture) the mistakes of its topics and those whose words
    it all holds.
  - `learner-errors.ts` (`readLearnerErrors`): rows grouped by error type;
    levels and examples sorted in CEFR order (Wörter's order within a level).
    An unknown level or topic, a level given twice, or an example of an error
    type without figures stops prepare. `text_id` stays nullable.
  - `false-friends.ts` (`readFalseFriends`): the word is the most frequent
    list word whose lemma is exactly the German (case counts: *Lokal* is the
    noun, *lokal* the adjective; *Objektiv* has no list word). A German word
    given twice stops prepare.
- **Load**: each module declares an `ImportedCollection`. Relationships
  (topic, words, the false friend's word, the example's topic) are written and
  fingerprinted as the stored ids the loads before gave them; one the bundle
  doesn't hold is left out (as a phrase's words are), so a later import that
  brings it counts as a change and updates the document. Array rows (levels,
  examples) are fingerprinted as plain values, without Postgres's row ids.
- **Collections** (`collections/GrammarMistakes.ts`, `LearnerErrors.ts`,
  `FalseFriends.ts`; their shared sidebar in `collections/imported-sidebar.ts`):
  drafts and versions, lifecycle (archive instead of delete), read-only
  import key and the import's bookkeeping, the edited-flag hook. Indexed for
  the pages: the mistake's `topic`, `learnerRelevant`, `relevance`, the two
  word lists (`grammar_mistakes_rels.words_id`), the learner sentence's topic
  (`learner_errors_examples.topic_id`). The learner error's figures per level
  are measured figures: read-only, `access` false for create and update. The
  mistake's link must be https on save too.
- **Pages** (`src/features/mistakes/`, `src/features/false-friends/`):
  repository → service → view model, as elsewhere. `MistakeService`
  (`getTopicTraps`, `getWordConfusables`) and `FalseFriendService`
  (`getPage`), both linking words through #24's `SentenceWordRepository`, so
  only published, active words link. `markedSentence` splits a `[bracketed]`
  sentence into parts. Components of their own (`TopicTraps`,
  `WordConfusables`, `MistakeCard`, `FalseFriendsPageContent`), registered in
  the grammar and word pages by one prop each, fetched in the routes beside
  the existing services.
- **Seed fixture**: *schön* (rank 120) joins the extra words, so *schon* and
  *schön* come with their mistakes. 225 mistakes (the 211 of its 32 topics,
  198 learner-relevant, no cap needed, and 14 whose words it all holds:
  *schön*'s 12, *wissen*'s, *Mann*/*man*), all 11 learner errors (194
  sentences) and all 88 false friends (only *also* links: the other words are
  not in the fixture). 111 words, 865 phrases (*schön* completes 7).

## Decisions

- **Learner errors: one document per error type** with `levels` and
  `examples` as array rows, not a collection per sentence. The error type is
  Wörter's stable identity (an example has none: `text_id` can be empty and
  four sentences repeat); its figures and sentences are edited together; 11
  documents keep the import and the admin small. A topic page needs one
  indexed query on the examples' topic column.
- **A sentence's own topic decides** where it is shown, not its error type's
  topic (most `G_Morphol_Wrong` sentences are about noun plurals or pronouns,
  not adjective endings); the rate shown is its error type's at its level.
- **https only**: Wörter's one http link is left out rather than rewritten.
- **Source** is a select (LanguageTool, Wörter) and fails prepare on an
  unknown value, like relevance.
- **Wörter's `correct`** is shown with the visible label *Correct example*:
  for LanguageTool's rules it is a correct example of the rule
  ("Die Stadt hat 2,1 Millionen Einwohner."), not the wrong sentence
  corrected.
- **Confusable words**: grouped by the set of other words; a mistake whose
  other word has no page (archived) goes to the group without a word; groups
  with a word first. The 6 mistakes that are not learner-relevant are shown on
  word pages (the brief: they are word-specific).
- **The false friends page is linked from the word list**, not the header
  (the header is shared by several workers and already long).
- **False friends' alternatives** (`actualise|actualize`,
  `Paragraph|Paragraf`) are shown as `a / b`; the stored values stay
  Wörter's.
- **No hide rule** for mistakes and false friends: "hide vulgar and offensive
  words" filters words and example sentences; mistakes and learner sentences
  are not examples, as #26 decided for phrases.
- **Old hand-written fields stay**: the words' and grammar topics'
  `commonMistakes` (English and Bangla) remain for editors; imported topics
  have none, so the page shows the new section.

## Tests added or updated

- `prepare-grammar-mistakes.test.ts` (6), `prepare-learner-errors.test.ts`
  (5), `prepare-false-friends.test.ts` (4): the tiny Wörter database gained
  the five tables with the snapshot's column definitions
  (`test-support/worter-mistakes.ts`, registered in `worter-database.ts`).
- `load-grammar-mistakes.test.ts` (6), `load-learner-errors.test.ts` (6),
  `load-false-friends.test.ts` (4): first import (published, relationships by
  stored id), repeat untouched (and, with Postgres's array row ids, still
  unedited), unedited change updated, editor's change → conflict, removed →
  archived, a missing word or topic left out and linked by a later import.
- `mistakes-collections.test.ts` (17): fields, indexes, options, https link,
  read-only figures, import key, bookkeeping, access, drafts, edited flag.
- `src/features/mistakes/`: `marked-sentence.test.ts` (3), `service.test.ts`
  (7), `mistakes-sections.test.tsx` (7). `src/features/false-friends/`:
  `service.test.ts` (4), `false-friends-page-content.test.tsx` (3).
- Adapted: `bundle-files.test.ts` (three new files), `cli-args.test.ts`
  (*schön*), `seedFixtureWords.test.ts` (111 words, 865 phrases),
  `word-browse.spec.ts` (111 words, das Okay on page 19), `phrases.spec.ts`
  (865 phrases; page 2 starts with *zu sich kommen*), `progress.spec.ts`
  (107 A1 words, after merging #40).
- `migration-issue-33.test.ts` (3): the tables and indexes, and a `down`
  that runs after an import.
- E2E `tests/e2e/mistakes.spec.ts` (4): *noun plural*'s 18 mistakes (the
  wavy underline checked as CSS) and 11 learner sentences by level with their
  rate; *schön* → *schon* → *schön*; the false friends page from the word
  list (88, *Advokat* first, *Warenhaus* last, *also* → its word page); the
  Bangla UI.

## Verification

- **Migration** `20261211_143718_issue_33_mistakes`, generated last, on top
  of main's latest (#40's `20261211_135552_issue_40_progress_view`; the first
  one, on top of #25's, was deleted and generated again after merging #40).
  Its generated `down` dropped the constraints on the three collections after
  `DROP TABLE ... CASCADE` had already removed them, and narrowed the import's
  collection enums while rows still named the collections: both fixed by hand,
  as in #26 (`migration-issue-33.test.ts`, red first, and red again on the
  regenerated file before the patch). On Postgres with push off: main's 29
  migrations as batch 1, this one as batch 2 (0.73 s), `pnpm seed`, an import
  conflict on a mistake inserted, `migrate:down` (0.19 s: the conflict and the
  three collections' counts removed, #40's tables and the other data kept),
  `migrate` (0.73 s), `pnpm seed`: all pass.
- **Import check as the live deploy runs it** (before the merge of #40):
  my database recreated, main's 28 migrations (push off), main's seed and
  main's full import with main's code (`f8b7169`, from `git archive`): 40 min
  2 s, peak RSS 2.24 GiB, one open conflict (the *Essen und Trinken* topic
  tag) and one edited document (that tag). Then my branch: `migrate` (1.05 s),
  `pnpm seed`, and the full import with
  `NODE_OPTIONS=--max-old-space-size=4096`: 2 min 36 s, peak RSS 2.71 GiB.
  Grammar mistakes 1,262 (1,037 created, the seed's 225 untouched), learner
  errors 11 (8 updated, 3 untouched), false friends 88 (71 updated, 17
  untouched); the same counts in Postgres as below; no new conflict, no
  document edited but that tag. Re-import: 2 min 9 s, peak RSS 2.66 GiB,
  every document untouched. On the production build against that database:
  *noun plural* shows 18 mistakes and 11 learner sentences (A2–C1);
  `/en/words/schoen` 12 mistakes, "schön or schon?" with the explanation,
  linked to *schon* (3, "schon or schön?"); `/en/false-friends` 88 entries
  with 72 word links, all answering 200; the Bangla pages too; 56–294 ms a
  page.
- **Full import** of the snapshot into my database (seeded first), with
  `NODE_OPTIONS=--max-old-space-size=4096`: 48 min 47 s, peak RSS 2.19 GiB.
  Grammar mistakes 1,262 (1,037 created, the fixture's 225 untouched);
  learner errors 11 (8 updated: their sentences' topics the fixture lacked are
  now linked; 3 untouched); false friends 88 (71 updated: now linked to their
  words; 17 untouched: *also* and the 16 without a list word); words 15,033,
  examples 133,417, phrases 14,979 as before. In Postgres: 530 mistakes with a
  topic, 513 learner-relevant with one, 1,086 links, 176 word rows (97 right,
  79 confused), 66 level rows, 194 learner sentences (156 with a topic), 72
  false friends linked, none edited. On the full data the topic, word and false
  friends pages answer in 45–230 ms.
- **Re-import**: 2 min 35 s, peak RSS 2.79 GiB; every document of every
  collection untouched (1,262 + 11 + 88 of mine), 0 created, 0 updated, no
  conflict but the open *Essen und Trinken* topic tag one the seed makes; still
  none edited. The snapshot's checksum is unchanged.
- **Seed fixture** regenerated in 6 s (peak RSS 870 MB); a second `pnpm seed`
  leaves all its mistakes, learner errors and false friends untouched.
- **CI, the way GitHub runs it**, on my database recreated from scratch:
  `pnpm lint` (clean), `pnpm test:unit` (262 files, 2,442 tests), `pnpm build`,
  `pnpm seed`, then the e2e suite on the production build with one worker:
  243 passed. The first e2e run found one failure of mine: *ganz schön* now
  sits among the first 50 phrases, so page 2 starts with *zu sich kommen*
  (`phrases.spec.ts` updated, the database recreated and the whole suite run
  again).
- **After merging main (#40)**, again from a recreated database: `pnpm lint`
  (clean), `pnpm test:unit` (271 files, 2,494 tests), `pnpm build`,
  `pnpm seed`, e2e with one worker: 246 passed. The first run had one failure
  from the merge: #40's progress spec counts the fixture's A1 words (106;
  *schön* makes 107); updated, the database recreated, the suite run again.

## What can be learned

- An edited document whose Wörter values did not change counts as
  *untouched*, so a repeat-import test cannot tell an unedited document from
  one the fingerprint wrongly calls edited. A mutation (array row ids leaking
  into the fingerprint) passed the plain repeat test; the test now also
  checks that a later Wörter change *updates* the document.
- Wörter's columns don't always mean what their names say: `correct` is the
  corrected sentence for Wörter's own mistakes but an example of the rule for
  LanguageTool's. Looking at the rendered page caught it.
- A false-friend lemma match must be exact: case-insensitive matching would
  link *Objektiv* (the lens) to *objektiv* (the adjective).

## Known follow-ups

- The old hand-written `commonMistakes` fields on words and grammar topics
  could be retired now that mistakes are content of their own.
- Bangla messages for mistakes and learner errors, when Vashabid adds Bangla
  content.
- The fixture links only *also* among the false friends; a word page for the
  others needs the full import.
