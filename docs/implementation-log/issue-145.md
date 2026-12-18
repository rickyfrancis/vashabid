# Issue 145 Implementation Log: the exam word list, the exam path and the quick check

## What was achieved

- **The exam word list comes in through a command**, like the exam bundle (ADR 0008). Its file format is described for
  authors in [`docs/exam-word-list.md`](../exam-word-list.md), with a small invented example made of the seed fixture's
  words. The real list is never in the repository.
- **`pnpm exam-words:check <file>`** names the line and the field of each mistake and needs no database.
  **`pnpm import:exam-words <file>`** matches each list entry to a word by lemma and word type, as the import key is made,
  or to the word its line names; it prints how many matched, which matched more than one word (to settle in the file) and
  which matched none, the missing words. The same file again changes nothing; an entry that left the file is retired; a
  broken file imports nothing; the words themselves are never written.
- **The exam path**: "Learn new words from the exam word list", off by default, on the Words page. With it on, today's
  new words are the words the learner added, then the list words not yet in the vocabulary, most frequent first across the
  whole list, under the daily new-word limit; they are stored added how: exam path. Once every list word is in the
  vocabulary, the batch path goes on. With it off, or with no list, nothing changes.
- **"Words" in the exam navigation leads to `/exam/words`**: the exam topics with "learnt x of y" and the known words,
  "Other topics" for entries without one, the review one tap away and the setting. A topic page lists its words with
  meaning (Bangla where reviewed and the interface is Bangla) and learning stage.
- **The quick check** (`/exam/words/check`, `?from=<topic>`): 20 list words at a time as real checkboxes named by the
  German word, two ticked words then asked by meaning with three options, a wrong answer taking its tick back, and the
  count announced. What stays ticked becomes known words through `addWord`, as on a word page.
- **The download, the deletion and the privacy policy** take the setting with the exam profile.

## How it was implemented

See "Exam word list", "List entry", "Exam topic", "Missing word", "Exam path" and "Quick check" in the glossary. In short:

- `src/lib/exam-word-list/`: the file (`list-file.ts`), the commands, and the import (`load.ts`) through
  `loadImportedCollection`, the Wörter re-import rules, into the collection `exam-list-entries`. The matched word is an
  imported field, so a word the Wörter import brings later is matched at the next import of the list, and an editor's
  change in the admin area is kept (an import conflict where the file brings other values).
- The learning engine knows nothing of lists: the learner context carries `examPath`, the list words' ids, and
  `todaysNewWords` puts them in path order and takes them before the batch path. `review.server.ts` fills it only for an
  account with the exam feature, the setting on and a list imported (`exam-path.server.ts`).
- `src/features/exam-area/words/`: a repository reading the list straight from the tables (learners can't list it through
  the API), a service over the learner state, server actions and the pages.
- **The quick check stores nothing of its own, and the server still decides.** The ticks live in the page until the group
  ends. The questions come with a token the server signs (HMAC with a key made from the site's secret): the learner, the
  ticks, the words asked and an hour. Ending the group needs that token, the same ticks and one answer to each question;
  the words asked are picked from a number made from the secret and the ticks, so asking again brings the same questions.
  A failed request keeps the ticks and can be sent again; `addWord` adds nothing twice, also from two tabs at once.
- **The next group goes on after the last word's place** (rank and id), so a word hidden, retired or published between
  two groups skips and repeats nothing.
- **In Bangla the options are Bangla only when all three have a reviewed meaning**: a lone English option would give the
  answer away.
- **The exam path asks for the list word ids alone** on every review action, kept for a minute and forgotten by an import.
- **The seed loads the invented list only with `SEED_EXAMPLE_EXAM_WORD_LIST=true`**: the live site is seeded too.
- **The placement test's question is reused**: `placementQuestion` takes the number of wrong options, and `questionNear`
  is the placement test's search for wrong options, now shared.

## Tests added

- `list-file`, `commands`: the format, each mistake by line and field, the example, no database for a check or a broken import.
- `exam-word-list-postgres` (real Postgres): matching by lemma and word type and by the word named, the report, the same
  file again, retiring and coming back, a broken file, the seed's example and a real list.
- `engine`, `review-engine`: the order of new words on the exam path, the limit, skipped words, the batch path after the list,
  added how: exam path. `placement-question`: three options.
- `exam-words-postgres` (real Postgres): the list words as the pages read them, the setting, and a review that brings list
  words in path order.
- `words/service`: topics, "Other topics", hidden words, topic words, groups of 20, questions, ticks taken back, what is refused.
- `quick-check`, `words-page-content`, `exam-header`, `privacy-page-content`: what is seen and heard, in both languages.
- `tests/e2e/exam-words.spec.ts` at 360 px on the production build: the quick check marks words as known and the next review
  brings list words in path order; the batch path without the setting; nobody without the feature finds the pages.

## What can be learned

- **Exam topics stay off the words.** Writing them into a word's topics would have made 2,400 words edited documents, which
  later Wörter imports skip. A collection of its own, with the matched word as an imported field, keeps both imports apart.
- **A count is no place.** The first cursor was the place of the last word in the list as it was then; one word hidden or
  published in between moved every later word, and one was skipped. A word's rank and id stay where they are.
- **What the browser sends back must be what the server asked.** Without the token, a request with any 20 list words and
  no answers made them known words. Base64 hides nothing: the token says what was asked but not the answers.
- **A unique index is the only guard against two tabs.** Looking first and adding after leaves a gap; the engine now
  takes a refused insert as "added meanwhile".

## Known follow-ups

- The real list file is private content work; the missing words come in through the Wörter import.
- Choosing a topic for the exam path to go next is a later step (decided in the issue).
- The ticks of an open group are kept in the page only: a reload before "Go on" loses them.
- Phrases of the list are a later issue.
