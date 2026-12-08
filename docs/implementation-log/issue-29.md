# Issue 29 Implementation Log: search by any form

## What was achieved

- **Search finds words as learners meet them.** A query matches a word's
  headword, its lemma, every inflected form and its English terms:
  - *ging* finds *gehen*, *Frauen* finds *die Frau*, *besser* finds *gut*,
    *den Frauen*, *Männer*, *am besten*, *guten* their words;
  - a **separable verb** is found by its split form (*fängt an*), written
    apart (*fängt … an*, *fängt morgen an*, *macht es wieder gut*), joined as
    in a subordinate clause (*anfängt*, *anfing*) and with *zu*
    (*anzufangen*, *wiedergutzumachen*);
  - an **English term** matches as a whole word, in any case (*go* finds
    *gehen*, no longer *gut* through *good*); a leading *to* is optional, since
    Wörter writes *begin*, not *to begin*. Approved Bangla terms match the
    same way; pending Bangla still can't be found.
- **Ranking**: an exact headword or lemma first, then a form, then an English
  term, then everything else that matches every token (part of a headword:
  *Bahn* finds *der Bahnhof*; a CEFR level, a word type, a topic: *A2 verbs*);
  within each, the most frequent word first. An ambiguous form lists every
  word it belongs to (*sein*: the verb, then the determiner).
- **The translator** links an inflected form in a sentence through the same
  index (*Sie ging* → *gehen*, *besser* → *gut*), the most frequent word where
  two share a form, before its suffix heuristics.
- **Fast on the full import**: every query measured takes 101–202 ms over
  15,033 words (table below).
- **The seed fixture** adds *anfangen* (rank 295, batch 3); *gehen*, *gut* and
  *die Frau* were in it.

## How it was implemented

- **A search index of forms, derived, on the word** (the brief's choice
  between a field on the word and a collection of form → word rows): a hidden
  group `searchIndex` with three arrays of keys, `headwords` (headword and
  lemma), `forms` (case forms, plural, genitive, declension, comparison,
  principal parts, every conjugation cell, the derived separable forms) and
  `meanings` (English terms and approved Bangla ones, each whole and word by
  word). Each `key` is indexed. Chosen over a collection because it is
  written with the word in the same Payload call (a collection would mean
  ~340,000 Local API creates in the import, or writing past Payload), is
  removed with the word, and its tiers come from which array matched.
  `collections/words/search-index.ts`, registered in `Words.ts`.
- **Folding** (`features/search/search-keys.ts`): `foldSearchKey` lowercases,
  turns umlauts into their base letter, ß into ss and punctuation (*geh!*,
  *fängt … an*) into space. A query is looked up by the folds of all its
  `generateGermanAlternatives` spellings, so *Maedchen*, *Madchen* and
  *Mädchen* all reach *das Mädchen*, as search folded input before.
- **What goes in** (`features/search/word-search-index.ts`): Wörter's
  alternatives are split (*die Männer / die Mannen*), a form is stored as
  written and without its article (*den Frauen*, *Frauen*; also *ein*, *kein*
  and a parenthesised *(das)*), a superlative also without *am*. For a
  separable verb, every finite cell whose trailing words make up the prefix
  is also stored joined (*fängt an* → *anfängt*; *macht wieder gut* →
  *wiedergutmacht*), and the lemma with *zu* after the prefix
  (*anzufangen*). Wörter's forms seen are not imported, so they are not in it.
- **Derived, not typed, not fingerprinted**: the `keepSearchIndex`
  beforeChange hook derives it from the saved word (a partial update merged
  onto the stored one) on every save, an editor's or the import's, and
  replaces whatever a save sends. It is not part of `importedValues`, so it
  never makes a word edited.
- **The import keeps it too** (`worter-import/search-index.ts`, one line in
  `load.ts`): after the words load, `refreshSearchIndex` derives every stored
  word's index and writes it straight to the document (`db.updateOne`: no
  hooks, no version row) where it differs, so words imported before the
  index, or before a change to its derivation, get it and stay untouched. It
  reads 500 words at a time and gives each array row an id (a direct write has
  no field hooks to do it; Postgres refused rows without one).
- **Memory**: the update rules read every stored word (latest versions, every
  field). With the index that read ran a re-import of the full snapshot out of
  heap (2 GB). An imported collection now names its `derivedFields`, which
  the import neither writes nor fingerprints, and that read leaves them out.
- **The query** (`SearchRepository.findWordPage`):
  - *exact matches*: the whole query against `headwords`, `forms` (and, for a
    query of three to six words, the first word with its last word or words as
    a separable verb's particle, kept only where they make up the verb's
    prefix) and `meanings`, one array per query, read whole and ranked by tier
    then rank;
  - *the rest*: every token as plain columns (the ids its forms and terms
    belong to, its CEFR level, word type, topics) plus the `headwords` array
    (exact or `contains`), the exact matches left out, counted and paged by
    rank in the database; only the page's twelve words are read in full.
  - Why: on the full import Payload's `find` costs about 0.25 ms per document
    returned (2.3 s for the 8,771 nouns even with `select`; Postgres returns
    them in 15 ms), and a `where` naming the three arrays at once joins all
    three tables, multiplying each word's rows. The first version did both and
    took 0.5–3.8 s a query.
- **Migration** `issue_29_search_index`: the index tables and their key
  indexes, then `refreshSearchIndex(payload, req)` in its transaction, so
  every stored word is found right after deploying, not only after the next
  import. Its `down` drops only the index tables.

## Tests added or updated

- `features/search/word-search.test.ts` (new; the search service over the
  real repository and an in-memory `find`, `test-support/in-memory-find.ts`):
  conjugated, noun case, declension and comparison forms; separable forms
  (split, apart, joined, *zu*, a several-word prefix, a wrong particle);
  English as whole words, a longer term's words, an optional *to*; ranking
  (*sein* lists both, headword before form before English, English by rank);
  the old word tests ported (headword and lemma, umlaut spellings, part of a
  headword, approved Bangla only, *A2 verbs*, archived words left out,
  paging, paging across the tiers).
- `lib/payload/words-search-index-collection.test.ts` (new): the save hook
  (new word, an editor's changed form, a partial update, a typed index
  replaced), hidden with indexed keys, not fingerprinted.
- `lib/worter-import/load-search-index.test.ts` (new): imported words found
  by their forms; a word imported before the index gets it untouched with no
  version row; a repeat import writes nothing; an edited word found by the
  editor's forms; the stored read leaves the index out; the refresh covers a
  word written in Vashabid.
- `lib/payload/migration-issue-29.test.ts` (new).
- `features/translator/dictionary-provider.test.ts`: forms through the index;
  a shared form goes to the more frequent word.
- Updated: `features/search/service.test.ts`, `repository.test.ts` (word
  matching moved to the service-level tests), `seedFixtureWords.test.ts`,
  `cli-args.test.ts`; the fake Payload's `db.updateOne` refuses array rows
  without an id, as Postgres does.
- E2E `search-by-form.spec.ts` (new): *ging*, *Frauen*, *besser*, *fängt an*,
  *fängt … an*, *anzufangen* first in the results, an English term, *sein*'s
  two words, in the English and the Bangla UI; the result opens the word page.
