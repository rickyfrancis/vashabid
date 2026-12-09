# Issue 24 Implementation Log: tap any word in a sentence

## What was achieved

- **Every example sentence links its words to their words** (token links).
  Prepare links each of Wörter's sentences against every list word, the
  import stores the links on the example, and the word page shows each
  linked word as a link to its word page: tapping *ging* in *Er ging ins Bad,
  um zu duschen.* on *um*'s page opens *gehen*.
- **The linker** is a pure module (`src/features/token-links`): a sentence in,
  its tokens out, each with its span and the list word it belongs to (or
  none), behind a form lookup port. It handles:
  - **ambiguous forms**: the most frequent word (the lower rank) wins;
  - **separable verbs**: the particle at the end of its clause is linked
    with its verb (*Das fängt ja gut an!* → both to *anfangen*), joined forms
    too (*anfängt*, *anzufangen*); not when the "particle" is an adjective
    (*Es geht mir gut.*) or a preposition with its object (*Er geht an den
    Strand.*);
  - **sentence-initial capitals**: the more frequent of the word as written
    and in lower case (*Essen* → *essen*, *Ich* → *ich*); mid-sentence a
    capital is a noun unless nothing matches, and the polite *Sie*/*Ihnen*
    are pronouns;
  - **contractions** link to their contraction word (*im*, *zum*), an elided
    *geht’s* to *gehen*;
  - **names, numbers and punctuation** are not linked.
- **i+1 scores**: prepare keeps Wörter's figures; an editor's save in the
  admin relinks the sentence and recomputes them (the highest batch of the
  other words, the number of unknown words). The prepare tests and the
  bundle's manifest report the agreement and the kinds of disagreement
  (below).
- **Two lookups, one result**: prepare builds its lookup from Wörter's tables,
  the admin from stored words through #29's search index; a test links all
  1,327 fixture sentences both ways and finds no difference.
- **Hide rule on every sentence**: with "hide vulgar and offensive words" on,
  a sentence is hidden when the page's word or any word it links to carries
  *vulgar* or *offensive*, on the word or on any meaning; the page says how
  many are hidden. Examples and news sentences alike.
- **Review cards (#37, merged in)**: a card's example follows the same rule:
  with the option on, a sentence that contains a vulgar or offensive word
  is not a card's example (one more query, only with the option on).
- **Keyboard and screen readers**: each sentence is one tab stop (a roving
  tab index), the arrow keys, Home and End move between its words, a
  visually hidden hint (the links' description) says so, German is marked
  `lang="de"`, a link's title is its word's headword, and the page's own word
  is marked, not linked.

## How it was implemented

- `linkable-forms.ts`: the forms of a word that the linker reads, from a shape
  shared by a prepared word and a stored word: lemma and headword without
  article, noun cases and plural, comparison and declension (declined
  comparatives and superlatives too), the simple-tense conjugation cells
  (single words and finite + particle), the words after the auxiliary in
  compound tenses, the principal parts, the joined separable forms, and
  Wörter's `forms_seen` (capitalised for a noun; for a separable verb only
  the forms with its particle, since the bare *fängt* is *fangen*'s).
- `form-lookup.ts`: the port (`wordsWithForm`, `verbsWithSplitForm`) and an
  in-memory adapter. `token-linker.ts` tokenises, picks candidates, links the
  split verbs; `i-plus-one.ts` scores a linked sentence.
- Prepare reads `forms_seen` (read-only), builds the lookup over **all**
  Wörter words (a subset links like the full import), links every example
  and writes the agreement into the manifest.
- Storage: one JSON field `tokenLinks` per example (`{start, end, word}`),
  the word stored as its Payload id, resolved from the import key at load;
  a token whose word isn't loaded is `null`. `formsSeen` is a measured JSON
  field on words. Both are imported fields covered by the fingerprint,
  projected only when non-empty, so documents imported before keep their
  hashes; both read-only in the admin (access false; the import and the hook
  write them).
- `collections/hooks/token-links.ts`: on create, or when the sentence or its
  word changes, the hook builds a lookup from the stored words whose search
  index holds one of the sentence's keys (two queries), relinks and rescores;
  `createEditedFlagHook` then marks the example edited. A translation-only
  save leaves links and scores alone. Skipped for the import.
- #29's index: the forms tier now holds everything `linkableForms` gives,
  plus the forms seen; the migration refills it for stored words.
- Word page: the example repository reads `tokenLinks`; a new
  `SentenceWordRepository` reads the linked words (published, active) in one
  query per page; the view model gives each sentence its segments and
  applies the hide rule per sentence; `LinkedSentence` renders them.

## Decisions

- **Sentence starts take the more frequent reading**, not "as written first":
  as written first linked *Ich*, *Sie*, *Wenn*, *Haben* to nouns in the
  snapshot's data.
- **Unknown words count names**: the linker has no named-entity recogniser;
  Wörter's figure excludes names. A length heuristic for names raised the
  agreement only to 83.6% and was dropped as unprincipled.
- **Relink only when the sentence or its word changes**, so a translation
  edit doesn't mark imported links as edited.
- **One tab stop per sentence**: the gehen page has 17 sentences of about ten
  words; a tab stop per word would put about 150 stops between the meanings
  and the forms. Screen readers still list every link.
- **The page's own word is not a link** (it would open the page it is on);
  it is shown in the accent colour.
- **JSON, not an array field**, for the token links: about 1.3 million token
  objects would be as many rows in an array table, twice with versions; a
  JSON column keeps one row per example and the Local API path of ADR 0003.
  Measured below.
- **Grammar examples (#31)**: #31 has not merged; it merges second and
  gives its examples token links through the same linker and hook.

## Tests added or updated

- `src/features/token-links/token-linker.test.ts` (14): spans, capitals,
  separable verbs, forms seen, declined comparatives, contractions, numbers,
  i+1 scores.
- `src/lib/worter-import/prepare-token-links.test.ts` (5),
  `load-token-links.test.ts` (4), `token-links-lookups.test.ts` (both lookups
  on the fixture).
- `src/lib/payload/token-links-collection.test.ts` (7): fields read-only;
  an edit relinks, rescores and marks edited; a translation edit doesn't;
  moving to another word rescores; create links; the import keeps its values.
- `src/features/search/word-search.test.ts`: declined comparatives and forms
  seen find their words.
- `src/features/words/sentence-links-view-model.test.ts` (4),
  `linked-sentence.test.tsx` (4); older view-model and component tests gain
  `segments`.
- `src/lib/payload/migration-issue-24.test.ts` (3).
- `src/features/learning/review-hidden-examples.test.ts` (2): a review card's
  examples with the hide option on and off.
- E2E `tests/e2e/token-links.spec.ts` (4): tap *ging* on *um* → *gehen*; one
  tab stop and arrows; the hide rule on another word's page, on and off; an
  admin edit relinks.

## Verification

- **Agreement with Wörter's i+1 scores**, full snapshot (132,577 examples):
  both figures equal for 106,754 (80.5%); the highest batch of the other
  words for 125,771 (94.9%), unknown words for 111,213 (83.9%). Disagreements:
  highest batch higher 4,337, lower 2,469; unknown words fewer 546, more
  20,818. On the fixture: 1,265 of 1,327 (batch 1,304, unknown 1,282).
  Kinds:
  - names (*Tom* in 5,310 sentences, *Deutschland*, *Berlin*), which Wörter
    leaves out of its unknown count;
  - Wörter's context lemmatiser (*den Armen* → *Armer*, *neues* → *Neues*);
  - separable verbs with adverb particles Wörter doesn't join (*hierbleiben*,
    *mitkommen*, *dabeihaben*);
  - *worden* (606 sentences), in no table.
- **Prepare** of the full snapshot: 2 min 40 s wall, 2.09 GB peak RSS;
  `examples.json` 66 MB → 165 MB with the tokens.
- **Full import** of the snapshot into a fresh database (push on): 30 gender
  rules, 15,033 words, 151 batches, 84 grammar topics, 1,642 grammar
  exercises, 132,577 examples and the milestones global created in **51 min
  43 s** (52 min 4 s wall, peak RSS 1.80 GB). Per collection: words 1,389.8 s,
  **examples 1,686.4 s** (#23 without links: 1,956.0 s), the rest 27 s. The
  machine was shared (load average 10–14 on 12 cores); the forms index grew
  only 5% (253,598 → 267,422 rows), so the slower words load (#29: under
  13 min in all) is most likely the contention.
  - Every example has token links: 1,052,148 tokens, 1,001,017 of them linked
    (95.1%); none edited; one version row per example.
  - The `token_links` column holds 68 MB of the examples table's 183 MB; as
    an array field it would have been about 1.05 million rows, twice with
    versions. **Chosen: one JSON column through the Local API** (ADR 0003):
    the examples load no slower than before the links, so writing them
    directly was not needed.
  - Every word has its forms seen (15,033).
- **Re-import** of the same snapshot: every document untouched (30, 15,033,
  151, 84, 1,642, 132,577, the milestones global), no version row written, in
  **3 min 7 s** (3 min 37 s wall, peak RSS 2.37 GB). The snapshot's SHA-256
  was the same afterwards.
- **Word pages on the full import** (`pnpm start`, median of five): *gehen*
  158 ms (127 word links), *sein* 101 ms, *haben* 93 ms; one query reads a
  page's linked words.
- **Checks** on a recreated database after merging main (nothing new on
  main): `pnpm lint`, `pnpm test:unit` (164 files, 1,796 tests), `pnpm build`,
  `pnpm seed`; `pnpm test:e2e --workers=1` against `pnpm start`: 198 passed.
  The word pages the issue names, checked in Playwright: *um* (tap *ging* →
  *gehen*, arrows between its words) and *gehen*.
- **After merging #37** (review cards): the migration regenerated on top of
  #37's and applied after the whole chain; on a recreated database `pnpm
  lint`, `pnpm test:unit` (176 files, 1,894 tests), `pnpm build`, `pnpm seed`,
  and `pnpm test:e2e --workers=1` against `pnpm start`: 202 passed.
- `prepare-examples.test.ts`'s import key test (four prepares) timed out at
  5 s three times while the machine's load average was 25–35; linking adds
  about 1 ms to a prepare there (2.7 s with and without), so it got a 30 s
  budget, as `load.test.ts` has.

## What can be learned

- Wörter's `forms_seen` is what makes the two lookups agree: without it the
  stored lookup missed forms only the corpus has (*seinen*, *lch*).
- A fingerprint over a new field must project it only when non-empty, or
  every document imported before changes hash and counts as edited.

## Known follow-ups

- Existing databases get token links at the next Wörter import (the
  migration adds the columns and refills the search index only).
- Names count as unknown words in an admin-recomputed score; a name list
  from Wörter would close most of the gap.
