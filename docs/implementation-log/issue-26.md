# Issue 26 Implementation Log: phrases

## What was achieved

- **Phrases have pages of their own.** Wörter's 14,979 idioms, fixed phrases,
  proverbs, greetings and sayings are imported into a new **Phrases**
  collection, keyed by the phrase text, and published as reviewed (ADR 0005).
- **The phrase list** (`/[locale]/phrases`, linked from the header) shows them
  most frequent first (Wörter's `sort`), 50 a page, each with its type, usage
  labels and first English term. `?word=<slug>` lists only the phrases with
  that word.
- **A phrase page** (`/[locale]/phrases/<slug>`) shows the phrase, its
  variants, types, usage labels, English, German note and example with its
  English, and the words it contains linked to their word pages (the word
  Wörter files it under marked). German is marked `lang="de"`; the UI is in
  English and Bangla.
- **The word page lists the phrases with the word**, most frequent first: the
  first 10, and a link to the phrase list filtered by the word for the rest
  (*der / die / das* has 171 in the seed fixture, 4,688 in Wörter).
- **Main phrase**: the 18 words Wörter learns in one phrase carry it and its
  English as an imported field group; the word page has it as its H1, with
  its English, linked to the phrase page when a phrase with that text exists
  (*leid* → *es tut mir leid*, *I'm sorry*). The word follows as secondary
  information (*leid — mostly learnt in this phrase*); the page's title stays
  the word.
- **Re-import rules apply** to phrases and to the main phrase like to every
  imported collection (fingerprint, edited documents, import conflicts,
  archiving).

## How it was implemented

- **Prepare** (`src/lib/worter-import/phrases.ts`, `readPhrases`): reads
  `phrases` and `phrase_words` read-only. The phrase text is the import key; a
  duplicate stops prepare. Types become kebab-case (`fixed_phrase` →
  `fixed-phrase`); `type` is the main type and `types` keeps all of them
  (2,799 phrases have several), main type first. An unknown type, match or
  usage label stops prepare. The example's source maps to an example kind as
  #23's examples do; `wiktionary-de` (1,381 phrase examples) is new to that
  map and is a dictionary example. Wörter's `sources` and id stay out (#54
  doesn't need them). The words come in the words' rank order with Wörter's
  headword flag, by import key.
- **Slugs** (`phraseSlug`): German letters spelt out as for words, other
  accents dropped (*Crème fraîche* → `creme-fraiche`), cut at a hyphen past
  80 characters (the longest phrase has 329). The more frequent of two
  phrases with one slug keeps it, the next gets `-2`. Slugs are assigned over
  every phrase, so a subset gets the full import's.
- **Subset** (`selectPhrases`): a bundle holds the phrases whose words it all
  holds, plus `extraPhrases` named by text. A full bundle holds every word,
  so every phrase. The seed fixture: 856 phrases whose words are all in
  batch 1 and the extra words, plus *es tut mir leid* (its *leidtun*, rank
  6,012, isn't in the fixture), 857 in all. The fixture also gets *leid*
  (word 145) as an extra word.
- **Load** (`importedPhrases`): an `ImportedCollection` like the others,
  registered with one line each in `bundle.ts`, `prepare.ts` and `load.ts`,
  after the words. The words are written by stored id from the words loaded
  before; a word the bundle doesn't hold is left out (as a subset's token
  links are), so when a later import brings it the phrase counts as changed
  and is updated.
- **Collection** (`collections/Phrases.ts`): phrase (indexed), slug (locked
  once imported), variants, type (indexed) and all types, usage labels (the
  words' labels), German note, English terms, example (German, English, kind,
  source id), words (an array of word relationship, **indexed**, and headword
  checkbox) and the measured figures in a read-only group only the import
  writes: frequency rank (`measures.sort`, indexed, the default sort),
  Tatoeba count, Leipzig frequency and unit, match. Lifecycle, import key and
  the import's bookkeeping as for every imported collection; drafts and
  versions; the edited-flag hook.
- **Main phrase** (`main-phrases.ts`, `collections/words/main-phrase.ts`): a
  `mainPhrase` group (phrase, English) on Words, in a tab of its own, read by
  prepare from `words.main_phrase` / `main_phrase_en`. In `importedValues` a
  word without one projects to nothing, so no stored fingerprint changes: the
  18 words with one are updated by the next import, every other word is
  untouched.
- **Pages** (`src/features/phrases/`): `PhraseRepository` (a page of phrases
  in rank order, optionally by word; one by slug; a slug by phrase text) and
  `PhraseWordRepository` (a word by slug with its main phrase; the phrase's
  words through #24's `SentenceWordRepository`, so only published, active
  words link) behind ports; `PhraseService` builds the list (canonical query:
  unknown parameters, page 1, a bad or past-the-end page and an unknown word
  redirect), the phrase page and the word page's phrases. The word page's
  phrases come from their own service call in the word page route, beside
  the vocabulary status, and render in components of their own
  (`WordMainPhrase` in the header card, `WordPhrases` after the examples), so
  `WordService` and the word view model are untouched.
- **The word's phrases are one query** on the array table's indexed word
  column (`'words.word': { equals: id }`, `phrases_words_word_idx`), sorted by
  the rank, limit 10, whose `totalDocs` gives the link's count.

## Decisions

- **Headword flag kept on each word row** of the phrase's `words` array
  (`{ word, headword }`), not as a second relationship list: one list keeps
  the words' order and the flag together, and the word page's query reads one
  indexed column. The phrase page marks the headword.
- **Words in rank order**: `phrase_words` has no position column, and matching
  words to their place in the phrase fails for inflected forms (*tut* for
  *leidtun*).
- **`types` kept** next to `type`: 2,799 phrases have more than one.
- **Usage labels**: the words' select (Wörter uses outdated, regional and
  historical on phrases, all three among the words' 19).
- **Fixture rule**: "phrases containing batch 1's words" would be 11,388 (one
  word alone has 4,688); the fixture keeps the phrases whose words it all
  holds (856), so every phrase page's words link, plus *es tut mir leid*.
- **Header link** for the phrase list (the word list is shared with #25).
- **Phrase list page size** 50; **word page** 10 phrases.
- **No hide rule for phrases**: "hide vulgar and offensive words" filters
  words and sentences; no phrase carries a vulgar or offensive label, and the
  phrase list shows no example sentences. A phrase's words that the rule
  hides still appear on the phrase page.
- **No Bangla on phrases** yet: Wörter has none, and nothing in this issue
  shows it (the spec's Bangla meanings are a separate concern).
- **Fixture manifest version**: regenerated from the snapshot, whose
  `worter.db` is the release `db-2026-11-28-examples-cefr`'s (as #34 notes),
  so the manifest keeps main's version and hash.

## Tests added or updated

- `prepare-phrases.test.ts` (12): every phrase in Wörter's order with every
  kept field, words in rank order with the headword flag; id and sources not
  kept, no example, usage labels; a duplicate phrase, an unknown type,
  further type, match or usage label stops prepare; `wiktionary-de` is a
  dictionary example; slugs (German letters, accents, `-2`); the subset rule
  and `extraPhrases` (an unknown one stops prepare); a word's main phrase.
- `load-phrases.test.ts` (8): first import (published, words by stored id,
  missing ones left out), repeat import untouched, unedited change updated
  (slug kept), editor's change → conflict, removed → archived, a word a later
  import brings updates its phrases; the main phrase stored on the word and
  untouched on repeat; a word imported before #26 updated, one without a main
  phrase keeps its fingerprint.
- `phrases-collection.test.ts` (7): fields, indexes (the word, the rank),
  read-only figures and import key, bookkeeping, access, the edited flag; the
  words' main phrase group.
- `src/features/phrases/service.test.ts` (10), `repository.test.ts` (4),
  `phrase-pages.test.tsx` (10).
- Adapted: `cli-args.test.ts` (the fixture's extra word and phrase),
  `bundle-files.test.ts` (`phrases.json`), `seedFixtureWords.test.ts` (107
  words, +1 test: the fixture's phrases and *leid*'s main phrase),
  `words-collection.test.ts` (the Main phrase tab), `word-browse.spec.ts`
  (107 published words).
- E2E `tests/e2e/phrases.spec.ts` (6): the list from the header (857, 50 a
  page, in Wörter's order, page 2); *es tut mir leid*'s page → *mir*'s word
  page → back; *leid*'s main phrase and its phrases, the main phrase → the
  phrase page → *leid*; *der / die / das*'s 10 phrases → the filtered list
  (171, page 2); a word without phrases, an unknown phrase; the Bangla UI.

## Verification

All on the coordination machine, whose load average stayed between 9 and 23
(other worktrees' imports and tests), so the times are upper bounds.

- **Full import** of the snapshot (`worter.db`, SHA-256 `589528…`) over the
  seed with `pnpm import:worter`: **54 min 33 s** (wall clock 54 min 51 s,
  peak RSS 2.02 GB), no conflicts: 15,033 words (1,329 s), 133,417 examples
  (1,557 s), 15,100 reading sentences (133 s) and **14,979 phrases in
  237 s** (14,122 created, 856 untouched from the seed, 1 updated: *es tut
  mir leid* now links *leidtun*). Phrases add about 4 minutes (7 %) to a
  full import. In the database: 14,979 phrases, 50,099 word rows (every
  `phrase_words` row), 14,980 version rows, 0 edited; 18 words with a main
  phrase. Tables: phrases 14 MB, their words 7.9 MB, versions 16 MB + 6.6 MB.
- **Re-import** of the same snapshot (`pnpm import:worter`, on the code
  merged with main): every document untouched, no version row, no conflict,
  phrases in **4.2 s**; **1 min 54 s** (wall 2 min 9 s). It needed
  `NODE_OPTIONS=--max-old-space-size=4096` (peak RSS 3.24 GB): with Node's
  default heap it ran out of memory while reading the stored words (peak
  2.39 GB). #34 measured this run at 2.37 GB peak, at the limit already; the
  phrases add 13.5 MB to the 358 MB bundle the process holds.
- **The word page's query on the full import**: the worst word, *der / die /
  das* (4,688 phrases), takes 15 ms in Postgres on `phrases_words_word_idx`.
  Pages on the production build (6 requests): the phrase list 0.02–0.05 s,
  its page 299 0.07–0.16 s, *der / die / das*'s filtered list 0.04–0.06 s
  (page 90: 0.05 s), *der / die / das*'s word page 0.11–0.18 s, *leid*'s
  0.09–0.10 s, a phrase page 0.02–0.03 s. The full import showed "All 4688
  phrases" unformatted; it now formats the count (*All 4,688*).
- **Seed fixture** regenerated after merging main (unchanged by the merge):
  107 words, 857 phrases (648 KB). `pnpm seed` loads the phrases in 14.5 s.
- **Migration** `20261210_115407_issue_26_phrases`, generated last, after
  merging main. Payload's `down` dropped the foreign keys to phrases after
  `DROP TABLE … CASCADE` had removed them and narrowed the import-history
  enums while rows still named phrases, as in #34; `down` now clears those
  rows and admin locks first and drops the keys before the tables
  (`migration-issue-26.test.ts`). On Postgres with push off: main's
  migrations, then this one as its own batch (0.67 s), `pnpm seed`,
  `migrate:down` (0.25 s), `migrate`, `pnpm seed` again, all passing.
- **Checks** on a recreated database: `pnpm lint` clean; `pnpm test:unit`
  242 files, 2,295 tests passed with `--maxWorkers=4` (with the default
  workers, three runs each had one or two timeouts at 5.2–5.8 s in main's
  `load-examples` and `prepare-reading-pool` tests, which take 2.8 s alone,
  at a load average of 16–22); `pnpm build`; `pnpm seed`. E2E against
  `pnpm start` with one worker: **235 passed** (4.1 min), 6 of them the new
  phrases spec.

### Fix round 1 (review r1)

- **Slug clash on re-import.** Prepare made slugs unique within a bundle
  only: a new import key whose slug a stored phrase had (Wörter renaming
  *es tut mir leid* to *Es tut mir leid*; the archived phrase keeps its slug)
  failed on the unique slug and stopped the import. The phrases loader now
  reads every stored phrase's import key and slug once (`storedPhraseSlugs`)
  and gives a new phrase whose slug is taken the first free `-n`
  (`withFreeSlugs`), never one a later new phrase of the bundle plans. A
  stored phrase keeps its slug: updates never write it. Tests at the load
  seam over two imports (a renamed phrase; a new, more frequent phrase given
  a stored phrase's slug by prepare; a third clash → `-3`).
- **A deleted word crashed its phrases' pages.** `ON DELETE SET NULL` leaves
  a null word in the phrase's rows; the phrase page now skips it. The word
  page's list and the filtered list query the indexed column and select no
  word rows, so a null row can't reach them; a service test keeps both. The
  import's projection already read a null word as null: such a phrase counts
  as edited, so Wörter's next change to it is an import conflict, not an
  overwrite.
- **The main phrase as the H1** (above).
- Checks on a recreated database: lint clean; unit 242 files, 2,303 tests
  (default workers); build; seed; E2E against `pnpm start`, one worker:
  **235 passed** (4.8 min).

### Fix round 2 (review r2)

- **An editor's main-phrase English was lost.** The words' fingerprint
  projection left the main phrase out whenever its phrase was empty, so
  English an editor gave a word without a main phrase didn't make it edited,
  and Wörter's next change overwrote it. The group is now left out only when
  both fields are empty (words stored before #26 keep their hash). Load-seam
  test: an editor sets English only → Wörter changes the word → a conflict,
  the English kept.
- **An edited primary type.** Changing `type` leaves `types` as Wörter gave
  them, so the list showed the new type and the phrase page the old ones.
  The page now shows the current `type` first, then the other `types` once.
- Checks on a recreated database: lint clean; unit 242 files, 2,305 tests;
  build; seed; E2E against `pnpm start`, one worker:
  **235 passed** (4.3 min).

## What can be learned

- Wörter's tables reuse its source names with variations (`wiktionary`,
  `wiktionary-de`, `wiktionary-en`): run prepare on the real snapshot early,
  before the fixture; the tiny test database only has what the test author
  thought of.
- A field group on Words whose subfield shares a top-level name (`english`)
  confuses name-based field lookups in tests; placing the tab after the
  word's own `english` kept them working.
- An array's relationship column in Payload's Postgres adapter is a plain
  indexed column (`phrases_words.word_id`) when the field says `index: true`:
  "phrases with this word" is one indexed join, no `_rels` table.

## Known follow-ups

- #42 decides from the timings above whether phrases are written by SQL
  (4 minutes of a full import).
- The re-import no longer fits Node's default heap (above): `import:worter`
  needs `--max-old-space-size=4096`, as #34 found for `import:worter:load`.
  Streaming the bundle per collection, or reading stored documents in pages,
  would lower the peak.
- Slow import unit tests (two loads or prepares per test, 2.8 s alone) time
  out at 5 s on a loaded machine.
- Bangla meanings for phrases, when Vashabid adds them.
- #38 and the learning options may want to mark phrases whose words a
  learner knows.
