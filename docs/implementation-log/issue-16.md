# Issue 16 Implementation Log: word identity model

## What was achieved

- Reshaped the word's identity to the model the Wörter import needs (spec #15,
  ADR 0002), before any import exists, without breaking a page or a test.
- **Headword and lemma are separate fields.** The field that used to be called
  `lemma` held the headword all along (*der Termin*); it is now `headword`, the
  admin title and the slug source, so slugs keep their `der-termin` style. A new
  required bare `lemma` (*Termin*) sits beside it. Lemma plus word type is the
  import key #17 matches on, and the admin duplicate check already pairs exactly
  those two fields.
- **Search and the translator match the bare lemma too.** That matters where the
  lemma is not part of the headword: Wörter has 148 such words, mostly nominalised
  adjectives (*der Deutsche* / *Deutscher*, *der Erwachsene* / *Erwachsener*).
- **Usage labels replace the register.** A word holds any number of Wörter's 19
  labels as stable kebab-case values (`regional-gdr`), shown in the glossary's
  wording in the admin and on the word page (English and Bangla). A neutral word
  has none; the word page shows no label row then.
- **Word types are Wörter's 12 parts of speech**; `phrase` and `idiom` are gone.
  The values are Wörter's own names in kebab-case (`article/determiner` →
  `article-determiner`, `preposition (contraction)` → `preposition-contraction`),
  read from the Wörter snapshot's `words.pos` column, so the import maps them one
  to one. Browse filter, search aliases (English and Bangla) and messages follow.
- **`usefulnessScore` is gone** from schema, admin, word page, messages, seeds
  and view models.
- **One migration** that keeps stored words: rename instead of drop, backfill,
  register mapping, guarded enum change, reversible `down`.

## How it was implemented

- **Renamed in meaning, then in storage.** All readers of the old `lemma`
  (word service, search, translator, home, metadata, repository sorts) moved to
  `headword` in the same commit as the field split, so every commit stays green.
  `splitGermanHeadword` still derives the article-free display from the headword
  and the noun's gender; it does not use the new lemma, because the two differ
  for words like *der Deutsche*.
- **Constants live in `src/features/words/constants.ts`** (word types, usage
  labels, and their admin names), re-exported from `collections/Words.ts`, as
  the word types already were. Pages use `UsageLabels.*` and `WordTypes.*`
  messages.
- **Seeds stay as they are, with the new fields.** Each seed word got its lemma
  (headword minus article) and empty usage labels. Wörter gives none of the ten
  seed words a word-level label (only meaning-level ones such as *essen*:
  colloquial), so empty is the truthful value. The seeder's idempotency check
  compares headword, lemma and usage labels.
- **The migration was hand-edited.** `payload migrate:create` asks
  create-or-rename questions interactively; it was answered "create" through a
  pseudo-terminal (`script`) and the output rewritten:
  - `lemma` → `headword` by `RENAME COLUMN` (and the version-table twin and both
    indexes), then a new `lemma` backfilled with
    `regexp_replace(headword, '^[[:space:]]*(der|die|das)[[:space:]]+', '', 'i')`.
    POSIX classes instead of `\s`, so no escape is lost inside the `sql` template.
  - `register` → rows in `words_usage_labels` / `_words_v_version_usage_labels`
    (`order` 1, as Payload numbers hasMany rows from 1) with the agreed mapping;
    neutral gets no row.
  - Word-type enum swap guarded by a `DO` block: a current word typed `phrase` or
    `idiom` raises an exception instead of failing a cast half-way or losing the
    word. Old version rows with those types only lose their word type (NULL).
  - `down` restores the register from the first label with an equivalent
    (colloquial → informal, vulgar → rude, literary → poetic, formal, slang,
    archaic; otherwise neutral), refuses words typed with a new part of speech,
    and renames everything back. The usefulness score comes back empty.

## Tests added or updated

- `src/lib/payload/words-collection.test.ts`: headword and lemma fields, slug
  generated from the headword through the real slug hook (`der-termin`, not
  `termin`), publication blockers for headword and lemma, usage labels (19
  values, `hasMany`, glossary labels, no `register`), the 12 word types with
  their admin labels, no `usefulnessScore`.
- `src/lib/payload/seed/seedWords.test.ts`: every seed word has a headword and a
  bare lemma; a stale lemma and a stale usage label are repaired on a repeat run;
  no `register` or `usefulnessScore` is written.
- `src/features/search/repository.test.ts`: matches the headword and the bare
  lemma (*Deutscher*).
- `src/features/search/normalization.test.ts`: Wörter's parts of speech as
  search tokens in English and Bangla; `phrase`, `idioms`, `বাগধারা` no longer
  are word types.
- `src/features/translator/dictionary-provider.test.ts`: *Erwachsener* finds
  *der Erwachsene* by its lemma.
- `src/features/words/service.test.ts`: usage labels in the detail view model,
  no `register`/`usefulnessScore`; the new types accepted as browse filters,
  `phrase`/`idiom` redirected.
- `src/features/words/detail-page-content.test.tsx`: labels rendered as a list
  and a quick fact, nothing for a neutral word, no usefulness.
- `src/features/words/browse-page-content.test.tsx`: new type options render.
- `src/lib/payload/migrations.test.ts`: the rename, the backfill, each register
  mapping, the phrase/idiom guard and the reverse steps (text-level, like the
  existing migration tests).
- Fixtures across home, search, translator, grammar and scenario tests now carry
  `headword` and `lemma` and drop `register`/`usefulnessScore`.

## Verification

- The migration was run on a real Postgres (the worker database): migrations 1–6,
  then rows in the old shape (every register value, a capitalised `Die Frau`, a
  `phrase` version row), then up, down, and up with a current `idiom` word. Up
  kept every headword, backfilled lemmas, mapped every register and left no
  register or usefulness columns; down restored registers and indexes; the idiom
  word stopped the migration with nothing changed.
- `pnpm run ci` on a freshly created database: lint clean, 75 files / 1062 unit
  tests passed, build passed, seed passed (10 words). The local e2e step (which
  runs against `next dev` with parallel workers) had 9–11 failures in the auth,
  onboarding and language-switch specs; `origin/main` fails the same 11 specs the
  same way on this machine under the same load, so they are not from this change.
- The e2e suite the way GitHub CI runs it (production build, `pnpm start`, one
  worker, on port 3101): 119 passed, none flaky.
- The e2e run caught one regression the unit tests had hidden: the word page
  title had lost its article, because a metadata fixture gave the view model an
  impossible shape. Fixed test-first.

## What can be learned

- A field rename is two changes: the meaning (what the value is) and the storage
  (the column). Doing the meaning first across all readers, with fixtures, kept
  the codebase green and made the migration a pure storage step.
- Payload's migration generator cannot be trusted with renames: answered
  non-interactively it drops and re-adds, which would have erased every
  headword. A text-level migration test that asserts `RENAME COLUMN` and the
  absence of `ADD COLUMN "headword"` catches a regenerated migration that lost
  the hand edits.
- `payload migrate` runs the files in `migrations/`, not just those in
  `migrations/index.ts`; to roll back a single migration, put it in its own batch.
- Substring search already found most bare lemmas inside headwords; the cases
  that make the lemma field necessary for search are the nominalised adjectives.

## Known follow-ups

- #17 sets lemmas from Wörter (the backfill gives *Deutsche* for *der Deutsche*,
  Wörter says *Deutscher*) and maps Wörter's `pos` and `usage` values with the
  kebab-case rule used here.
- Usage labels on meanings (spec #15) come with the meanings model.
- The admin duplicate warning still says "lemma and word type"; its query now
  hits the bare lemma, which is what the import key needs.
