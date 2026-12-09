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
    Strand.*), never past a comma, nor past *und*, *oder* or *sondern*
    when a new clause follows (*Er geht und fängt an.*: *geht* is *gehen*),
    though past one that joins two phrases (*Er fängt mit Sport und Musik
    an.*); when two words could take one particle, the one that reads as a
    verb does (rounds 1 and 2);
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
- **Review cards (#37, merged in)**: a meaning card's example links its
  words to their word pages, the card's own word marked, and follows the
  same rule: with the option on, a sentence that contains a vulgar or
  offensive word is not a card's example (round 2).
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
- **Grammar examples (#31)**: #31 merged first, so this branch gives them
  token links (see "After #31").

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
- `src/lib/payload/migration-issue-24.test.ts` (3);
  `migration-issue-29.test.ts` (+1: its refresh skips the forms seen).
- Round 1: `load-search-index.test.ts` (forms seen survive the refresh),
  `token-linker.test.ts` (+2: clause boundaries; *aber*/*denn* as
  particles), `token-links-collection.test.ts` and
  `token-links-lookups.test.ts` (+1 each: *Er geht und fängt an.*).
- After #31: `prepare-grammar-token-links.test.ts` (2),
  `load-token-links.test.ts` (+1), `token-links-collection.test.ts` (+1:
  a topic example's scores), `src/features/grammar/examples/linked-grammar-examples.test.ts`
  (3) and `.test.tsx` (2), e2e `token-links.spec.ts` (+2: tap *ging* on
  *possessives*; the hide rule on a topic page).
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

## Round 1 fixes (Codex review)

1. **The import's refresh dropped the forms seen from the search index.**
   `refreshSearchIndex` read words without `formsSeen` (and `wordType`) but
   derives the index from them, so every import rewrote each word's forms
   without the keys Wörter's corpora add (*mein*: *meine*, *meinen*, …):
   search missed them and an admin relink lost those links. The refresh now
   selects both. The fake Payload and `createInMemoryFind` now honour
   `select` (a shared helper, `src/test/payload-select.ts`), which is what
   let this through: with it, the refresh test and the two-lookups test go
   red without the fix. #29's migration refreshes before the `forms_seen`
   column exists, so it passes `{ formsSeen: false }` (without it a fresh
   migration chain fails: `column words.forms_seen does not exist`, seen on
   Postgres); this branch's migration refreshes with it.
2. **The particle search crossed clause boundaries.** *Er geht und fängt
   an.* linked *geht* to *angehen*. The search now stops at *und*, *oder*
   and *sondern*, as at a comma, one right after the verb included, and the
   same set ends a clause for the particle. The review also named *aber*
   and *denn*; measured on the snapshot's 132,577 sentences, stopping at them
   changed 27 sentences, every one for the worse (*Wer ruft denn nachts noch
   an?*, *Das sieht aber echt uncool aus.*: particles inside the clause; as
   conjunctions they follow a comma, which already stops the search), so
   they are left out. Against the old linker the boundary changed 14
   sentences, each the review's error (*Komm und sieh dir das an*: *Komm*
   was *ankommen*), and the shared set 82 more for the better (*Hier sieht es
   aber aus.* → *aussehen*). Full-snapshot agreement: both figures 106,781
   (was 106,754), highest batch 125,806 (was 125,771).

## After #31 (grammar examples)

- **Prepare** links a grammar topic's examples with the word examples
  (`linkSentence` over every Wörter word). The manifest reports their
  agreement apart: a grammar example has no own word, so Wörter's figure is
  the highest batch of all its words (`allWordsMaxBatch`). Seed fixture: 274
  of 320 (85.6 %); the rest are names (Wörter counts *Tom* as batch 3) and
  split separable verbs (Wörter scores *gibst … auf* as *geben*).
- **Admin save**: `relinkExample` relinks a topic-owned example as it does a
  word's; with no own word to leave out, every linked word counts: it writes
  `allWordsMaxBatch` and `unknownWords` and leaves `otherWordsMaxBatch`
  empty, as Wörter gives a grammar example none.
- **Topic page**: each example's words link to their word pages, one tab stop
  per sentence with the arrow keys; the linked words are read in one query;
  with "hide vulgar and offensive words" on, a sentence with such a word is
  hidden and counted, with a link to the settings. Proven at the view model
  (`linked-grammar-examples.test.ts`) and in Playwright: the fixture has no
  vulgar or offensive word, so the e2e test creates one and a topic example
  through the API.
- **Full import with all of it** (round 1 and #31, fresh database): 30
  gender rules, 15,033 words, 151 batches, 84 grammar topics, 1,642 grammar
  exercises, 133,417 examples (132,577 a word's, 840 a grammar topic's) and
  the milestones global created in **43 min 10 s** (43 min 31 s wall, peak
  RSS 1.97 GB; words 1,149.9 s, examples 1,415.3 s).
  - **Grammar examples linked: 840 of 840**; every example has links
    (1,057,521 tokens, 1,006,255 linked); none edited; one version row each.
  - The forms index keeps the forms seen: 268,070 rows (267,422 under the
    round-1 bug).
  - Grammar examples' agreement on the full snapshot (from the stored
    links): 705 of 840 (83.9 %) as Wörter's all words' highest batch; 97
    higher, 38 lower.
- **Re-import**: every document untouched (30, 15,033, 151, 84, 1,642,
  133,417, the global), no version row written, the forms index unchanged
  (268,070: the refresh derives what it stored), in **2 min 13 s** (2 min
  26 s wall, peak RSS 2.36 GB). The snapshot's SHA-256 was the same
  afterwards.
- **Final checks** after round 1 and #31, on a recreated database: `pnpm
  lint`, `pnpm test:unit` (190 files, 1,953 tests), `pnpm build`, `pnpm seed`,
  and `pnpm test:e2e --workers=1` against `pnpm start`: 208 passed.
- **Final checks** after round 2, on a recreated database: `pnpm lint`,
  `pnpm test:unit` (194 files, 1,965 tests), `pnpm build`, `pnpm seed`, and
  `pnpm test:e2e --workers=1` against `pnpm start`: 210 passed.
- **Final checks** after round 3, on a recreated database: `pnpm lint`,
  `pnpm test:unit` (194 files, 1,969 tests), `pnpm build`, `pnpm seed`, and
  `pnpm test:e2e --workers=1` against `pnpm start`: 210 passed.

## Round 2 fixes (Codex review)

1. **Und and oder join phrases as well as clauses.** *Er fängt mit Sport
   und Musik an.* left *fängt* unlinked. A coordinating conjunction now ends
   a clause only when a new one follows it: before the next punctuation a
   word that can only be a verb, or one that forms a separable verb with a
   later word there (*und hört dann auf*). The word before a phrase-joining
   *und* is still tried as the particle (*Sie sah mich an und ich sie.*).
   Widening the search let a second word claim a particle its verb had
   taken (*kommt es nun mal … an*: *mal … an* is *anmalen*), a fault the old
   boundary hid in some sentences; a taken particle now stays taken, and
   when two words could take one, the one that reads as a verb, or has no
   reading of its own (*Strengt mal … an!*), takes it, then one not at the
   sentence start, then the leftmost. On the snapshot's 132,577 sentences
   against round 1: 181 gain a separable verb, 69 change one, none loses
   one. Read through, about five are wrong, all from words the list lacks or a
   sentence missing its full stop (*Hühner … und brüten ihre Küken aus* →
   *auslegen*); the rest are right (*kündigte sich mit dunklen Wolken und
   aufkommendem Wind an* → *ankündigen*, *Wie lange hält … an?* →
   *anhalten*, was *anlangen*). Linked tokens 1,001,017 → 1,001,022, so no
   new full import (the review's condition). Agreement on the full
   snapshot: both figures 106,876 (round 1: 106,781), highest batch 125,919
   (125,806), unknown words 111,218 (111,213); grammar examples 706 of 840
   (705). Prepare of the snapshot: 11 s wall, 2.20 GB peak RSS. The seed
   fixture's tokens did not change.
2. **Archived words dropped out of the hide rule.** The words a page's
   sentences link to were read through the public access, which leaves out
   archived and unpublished words, so a sentence with an archived vulgar
   word showed again with hiding on. `SentenceWordRepository.findByIDs`
   reads every linked word past the access (server-side, labels only) and
   marks the published, active ones `linkable`; only those become links and
   carry a headword and slug. Word pages, topic pages and review cards share it.
3. **Review cards' examples are linked.** `PayloadReviewContent` resolves
   the examples' linked words in one read per session (the shared
   repository, which also gives the hide rule its labels), the card carries
   the sentence's segments, and the screen renders them with
   `LinkedSentence`: one tab stop, the hint, the card's word marked.
4. **The fixture's agreement is computed, not read.** The fixture command
   now records the slice of Wörter's form lookup the fixture's sentences
   ask for (`fixture/form-lookup.json`, 312 KB); the test replays it, runs
   the current linker over the fixture's examples and checks the thresholds
   and that the figures equal the manifest's (made with this linker). With
   separable-verb linking switched off the test goes red.

## Round 3 fixes (Codex review)

1. **The admin relink dropped archived words.** Its stored lookup read only
   published, active words, so an editor changing just the punctuation of a
   sentence with an archived vulgar word unlinked that word, and the hide
   rule no longer saw it. The relink now reads every word the search index
   finds, whatever its state, as prepare links to every Wörter word; whether
   a token is a link on a page stays `SentenceWordRepository`'s decision. An
   archived word now counts in an admin-recomputed i+1 score, as in
   Wörter's. The in-memory find, which imitates `findPublished`, gained
   `{ onlyPublished: false }` for the hook's `payload.find`.
2. **A number's punctuation ended the clause.** *Er fängt um 10.30 Uhr an.*
   and *am 3. Mai* broke the particle search. A number with its own
   punctuation (*10.30*, *10:30*, *3,5*, *3.*) is left out of the gap
   between two words in both boundary checks and the sentence-start check;
   a comma after a number still ends a clause. On the snapshot 22 sentences
   change, 21 for the better (*findet am 20. März statt* → *stattfinden*;
   *fährt um 7.45 ab* no longer *umfahren*; *zum 40. Mal* → the noun), one
   for the worse (*6.117 Russische Rubel* → the noun *Russisch*). Linked
   tokens unchanged (1,001,022). Agreement: both figures 106,879 (106,876),
   highest batch 125,924 (125,919), unknown words 111,218; grammar examples
   706 of 840. The fixture's tokens are unchanged; its recorded lookup was
   made again (the sentence-start check asks for other forms).
3. **The roving tab stop outlived its sentence.** On a review card, a
   learner who had moved to the 4th link and went on to a 2-link example
   had no tab stop. The tab stop now belongs to the sentence it was moved
   in; another sentence starts on its first word.

## What can be learned

- Wörter's `forms_seen` is what makes the two lookups agree: without it the
  stored lookup missed forms only the corpus has (*seinen*, *lch*).
- A fingerprint over a new field must project it only when non-empty, or
  every document imported before changes hash and counts as edited.
- A fake that ignores `select` hides every read that forgets a field; both
  fakes now honour it.
- A word list is worth measuring before it becomes a rule: *aber* and *denn*
  look like clause boundaries and almost never are one without a comma.
- A boundary that hides one fault can hide another: widening the particle
  search exposed second words stealing a taken particle (*mal … an*).
- Access rules are for showing, not judging: the hide rule must read words
  the public cannot see.

## Known follow-ups

- Existing databases get token links at the next Wörter import (the
  migration adds the columns and refills the search index only).
- Names count as unknown words in an admin-recomputed score; a name list
  from Wörter would close most of the gap.
