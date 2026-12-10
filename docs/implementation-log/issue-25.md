# Issue 25 Implementation Log: word relations, collocations, fixed prepositions, family, compounds, topics

## What was achieved

- **A word's relations are imported, editable and shown.** From Wörter, each
  word gets its **collocations** (50,937 rows), the **fixed prepositions** of
  adjectives and nouns (543), its **word family** (only the members Wörter
  shows, `shown = 1`: 53,740), its **common compounds** (`common = 1`: 14,124)
  and **how it is built** (`compound_parts`: 16,324), all in Wörter's order.
- **The word page** shows them in sections of their own: the fixed
  prepositions (*die Angst vor + Dat*: preposition with its case, English,
  example with English) above the collocations (pattern, preposition and
  case, an example with English and a news sentence's article link, the
  partner); then the word family (each member with its relation, and the word
  it comes through), the compounds and the parts (*der Angsthase = Angst +
  Hase*). German is marked `lang="de"`; English and Bangla UI strings. A
  section renders nothing when the word has no data for it.
- **Related words link to their pages** while they are published, active list
  words: a collocation's partner, a family member, a compound and a part. The
  others are plain words. A word never links to itself.
- **Weak collocations** are imported but not shown. The admin field
  description says what weak means.
- **Wörter's 27 topics merge into the topic tags** by their normalised German
  name (case, whitespace, *&* = *und*). A hand-made tag with the same name
  takes the topic's id as its import key and counts as an edited document (its
  editor's text stays; Wörter's differences become an import conflict); an
  unmatched topic becomes a new imported tag; unmatched hand-made tags stay as
  they are. A second import creates no tags.
- **Each word's topics** (`word_topics`: 8,647) fill its `topicTags`, an
  imported field of the word.
- **The re-import rules apply** to every new field: they are imported fields of
  the word or tag, so they are in its fingerprint. A Wörter change updates an
  unedited document; an editor's change makes it edited, and a later Wörter
  change an import conflict.

## How it was implemented

- **Own modules, registered in one line each.**
  - Prepare: `word-relations-prepare.ts` reads the five tables (called once
    from `prepareBundle`); `topic-tags.ts` reads the topics.
  - The prepared types, the Payload mapping and the fingerprint projection are
    in `word-relations.ts` (spread into `words.ts`).
  - The topic tags' imported collection, the merge by name and the loader are
    in `topic-tags.ts` (one loader line in `load.ts`, one bundle entry).
  - The fields: one file per group under `collections/words/`
    (`collocations.ts`, `fixed-prepositions.ts`, `word-family.ts`,
    `compounds.ts`, `word-parts.ts`), sharing `relation-fields.ts`, gathered in
    one "Word relations" tab (`relations.ts`, one line in `Words.ts`).
  - The page: the view model in `src/features/words/relations-view-model.ts`
    (one spread in the word service); one section component per group
    (`word-fixed-prepositions.tsx`, `word-collocations.tsx`,
    `word-family.tsx`, `word-compounds.tsx`, `word-parts.tsx`) sharing
    `relation-section.tsx`, gathered in `word-relations.tsx` (one line in
    `detail-page-content.tsx`).
- **Stored as imported field groups on Words** (arrays of rows), as the brief
  decided. The measured figures (collocation count, score, Leipzig score, case
  share; a fixed preposition's count, share, lift, object count, case share)
  are kept in a `measures` group that the admin shows read-only (create and
  update access false).
- **Collocations.** The pattern is a select of Wörter's seven patterns; prepare
  stops on an unknown one (as on any unknown part of speech, case, fixed list,
  relation, position, kind, role or confidence). The example's source kind is
  mapped as #23 maps it (`leipzig` is a news sentence); the link is kept only
  for news sentences. The example's source sentence id, `case_measured` and
  Wörter's provenance columns are left out (spec #15, as #23 left them out).
- **Weak collocations.** On the snapshot a weak collocation always sorts after
  all the word's strong ones (from sort 5); its score is at most 67.3 (strong
  ones go up to 9,725); Tatoeba-only weak ones have fewer than 5 sentences or a
  score under 20. 1,070 words have only weak collocations: their page shows no
  collocations section. The field description says this.
- **Fixed prepositions and `words.prepositions`.** `words.prepositions` exists
  only for verbs (1,147) and is imported by #21 as the verb's prepositions;
  `fixed_prepositions` covers only adjectives (168) and nouns (375). No fact
  is imported twice.
- **Links to list words** are stored as the related word's import key
  (`partnerWord`, `memberWord`, `compoundWord`, `partWord`) and resolved on the
  page with `findLinkedWords`, the mechanism #22 built for synonyms: one
  lookup for every linked word of the page (synonyms and relations together),
  published active words only. No relationship field, so no second write pass
  after the words load, and a word outside the list (or archived later) simply
  shows as plain text.
- **Topic tags.**
  - `adoptTopicTags` runs before the usual load: for each topic no tag holds
    yet by import key, the first hand-made tag (no import key) with the same
    name key gets the topic's id as its import key and the edited flag that
    `isEdited` gives it against the incoming values (a matching text is
    adopted unedited). A draft stays a draft. Then `loadImportedCollection`
    applies the usual rules: an edited tag is left alone and Wörter's
    differences become a conflict; unmatched topics are created.
  - The imported fields: the German name, the English name (new field) and
    description (Wörter's `about`, or the English name when it has none) and
    the order. The slug comes from the German name (`gefuehle-charakter`).
  - Topic tags gained a `lifecycleStatus` (active, archived) so that the import
    can archive a topic Wörter drops, an `importKey` and the bookkeeping
    fields (sidebar "Wörter import"), and the edited flag hook. The public
    read leaves archived tags out.
- **Editor-added topic tags survive** because a word's `topicTags` is in its
  fingerprint: an editor's added tag makes the word an edited document, which
  later imports leave as it is (a Wörter change to its topics becomes an
  import conflict).
- **`sense_topics` are not imported** (a topic per meaning; not asked for by
  the issue).
- **Light lists** (word browse and lists, search, the translator's index) leave the
  relation fields out of their queries, as they leave out the meanings
  (`withoutRelationFields` in `withoutMeaningFields`).
- **A relation without an example is written as an empty group** (every
  value null): Payload's Postgres adapter cannot write a group that is null.
  The fingerprint treats an example without a German sentence as none, so the
  read-back matches.
- **The update rules read the stored documents a page at a time** (shared
  `update-rules.ts`, every imported collection): an index of every document
  (id, import key, lifecycle status) for the run, then the documents in full
  for 250 bundle rows at a time. The re-import of the full snapshot ran out of
  memory without it (below).
- **Migration** generated after merging main (#38), as the next batch on top
  of #38's: purely additive in `up` (the five relation tables and their
  version twins, the topic tags' new columns, `topic-tags` in the import run
  and conflict enums). `lifecycle_status` defaults to `active`, so the
  hand-made tags stay public. The generated `down` was patched as #23 and #30
  patched theirs: the import run counts and conflicts that name topic tags
  are deleted before the enums shrink.

## Tests added or updated

- `prepare-word-relations.test.ts` (tiny Wörter database with the snapshot's
  real schemas, `test-support/worter-relations.ts`): collocations (Angst's
  full row, weak and news link, unknown pattern, no provenance), fixed
  prepositions, family (shown only, unknown relation), compounds (common
  only), parts (*Angsthase*, *Abfahrt*), topic tags and word topics.
- `load-topic-tags.test.ts` (fake Payload): the merge by name ("  essen  UND
  trinken " takes `food`, *Alltag* stays, *Gefühle & Charakter* is created),
  the matched tag edited with a conflict, a second import creating no tags, a
  matching text adopted unedited, the word's topics.
- `load-word-relations.test.ts`: the stored fields; a Postgres-shaped
  read-back stays untouched; an editor's change to a collocation example
  gives a conflict and keeps the compounds; a word imported before #25 is
  updated, not a conflict.
- `words-relations-collection.test.ts` (tab and order, read-only measured
  figures, pattern options and the weak description, import-key links, the
  topic tags description); `topic-tags-collection.test.ts` (import key,
  lifecycle, English name, public read without archived tags).
- `relations-view-model.test.ts` (through `WordService.getDetailPage`): fixed
  prepositions, non-weak collocations with links and one lookup, family and
  compounds linked, parts, no relations and no lookup.
- `word-relations-sections.test.tsx`: each section, nothing for an empty
  group, Bangla strings with the same keys; `detail-page-content.test.tsx`:
  fixed prepositions above collocations.
- `tests/e2e/word-relations.spec.ts`: *Angst*'s fixed preposition and
  collocations (weak ones absent, *haben* linked); its family and compounds
  linked or plain, through *der Angsthase* and back, to *ängstlich*; the topic
  tags without duplicates; *Angst*'s topic.
- Updated: the seed fixture (now with *die Angst*, *ängstlich* and *der
  Angsthase*: 109 words, 27 topic tags), `seedFixtureWords.test.ts`,
  `cli-args.test.ts`, `bundle-files.test.ts`, `repository.test.ts` (light
  lists), `words-collection.test.ts` (tab list) and the TopicTag literals of
  the service tests (`lifecycleStatus`).
- `load.test.ts`: a re-import of 600 words reads them in full at most 250 at
  a time; `load-search-index.test.ts` now expects the index read and the page
  read; `load-word-relations.test.ts`: an absent example is an empty group.
- `migration-issue-25.test.ts`: the tables, the topic tags' columns (active
  by default) and enum values, nothing dropped in `up`; `down` deletes the
  rows that name topic tags before the enums shrink.

## Verification

- **Full import** of the coordination snapshot (`WORTER_DB_PATH`, SHA-256
  `589528229615…`) into a fresh database (push on): **58 min 22 s** wall,
  2.21 GB peak. Per collection: gender rules 0.3 s, topic tags 0.3 s (27
  created), **words 1,495.4 s** (15,033; #23's run took 834.8 s for them
  without relations, other workers sharing the machine both times), batches
  1.2 s, grammar topics 3.3 s, grammar exercises 21.8 s, examples 1,742.1 s
  (133,417), reading pool 205.0 s, graded input links 0.4 s. Stored: 50,937
  collocations (12,603 weak), 543 fixed prepositions, 53,740 family members,
  14,124 compounds, 16,324 parts, 8,647 word topics; one version row per word
  (15,033). 0 conflicts, 0 edited.
- **Size.** The database is 1,009 MB. The relation tables take 29 MB, their
  version twins 26 MB (all version tables together: 490 MB). The versions'
  cost of the relations is about 2.6 % of the database, far from doubling it.
- **Re-import** of the same snapshot: the first try ran out of memory (Node's
  heap, about 2 GB) reading every stored word in full; #23's re-import had
  already peaked at 2.18 GB. After the update rules read a page at a time:
  every document untouched, **3 min 8 s** wall (words 126.5 s, examples
  38.5 s, the rest under 3 s), 2.21 GB peak. No new version row (words 15,033,
  examples 133,417 before and after), 27 topic tags, 0 conflicts, 0 edited.
- **Seed fixture** regenerated (109 words, 27 topic tags, 1,679 examples).
  Prepared from the snapshot it is the same as from the pinned release
  `db-2026-11-28-examples-cefr` (same database); the manifest keeps main's
  release provenance. A fresh `pnpm seed` adopts the hand-made *Essen und
  Trinken* as `food` (edited, one open conflict), creates 26 tags and leaves
  the other four hand-made tags as they are; a second `pnpm seed` leaves every
  document untouched and creates no tag.
- **Migration** on my database, recreated: main's migrations as batch
  1, a hand-made published tag inserted (active after `up`), this one as
  batch 2; `pnpm seed` with push off (one topic tags conflict and count rows);
  `down` (the conflict and counts removed, the 31 tags kept), `up` again and
  `pnpm seed` with push off. After that round trip the import adopts the 27
  tags again by name (27 conflicts: `down` dropped their English names), and
  the words stay untouched with no relations: their fingerprint still holds
  the relations, so only a Wörter change writes them again. A rollback drops
  that data; restoring it needs a fresh import.
- **Checks** after merging main (#38), on a recreated database: `pnpm lint`
  clean, `pnpm test:unit` **2,284 passed** (242 files), `pnpm build`,
  `pnpm seed`; the e2e suite against the production build on port 3102 with
  one worker: **233 passed** (3.6 min). A first full run had 6 failures: three
  word browse counts and the home page's topic (updated: the fixture has 109
  words, and the home page's six topics are now Wörter's first six by order,
  *Menschen & Beziehungen* first, instead of the hand-made *Alltag*), and two
  that passed on their own (#38's read mark, which takes about 5.4 s against a
  5 s wait, and a token links test); the clean rerun passed them all.

## Fix round 1 (review r1)

- **A word's parts show the forms written in the word.** Wörter splits
  *Krankenhaus* into *Krank* + *en* + *haus* (lemmas *Kranker*, *en*, *Haus*);
  the page showed the lemmas. It now shows each part as written (falling back
  to the lemma), keeps the link to the part's word on it, and puts the lemma in
  brackets beside a form that differs from it: *Krank (Kranker) + en +
  haus (Haus)*. Tests: three rendering tests in
  `word-relations-sections.test.tsx` (forms and lemmas differing, the same,
  a prefix).
- **A collocation keeps its case when Wörter measured none.** 16 non-weak
  collocations on the snapshot have no `case` but a `fixed_case` (*Aufnahme*
  + *in*, Akkusativ); the view model now falls back to the fixed case, and a
  measured case still wins. Test: `relations-view-model.test.ts` through
  `WordService`.
- **Checks** on a recreated database (main unchanged since the merge of #38):
  `pnpm lint` clean, `pnpm test:unit` **2,287 passed** (242 files),
  `pnpm build`, `pnpm seed`; e2e against the production build on port 3102
  with one worker: **233 passed** (3.4 min). On the live page *der
  Angsthase* reads *Angst + hase (Hase)*.

## Fix round 2 (review r2) and the merge of #26

- **A tag adopted on an editor's draft no longer stops the import.**
  Adopting a hand-made tag with an unpublished draft writes the import key
  onto the draft only (the draft stays a draft, nothing is published). The
  count check read the published rows, missed the key and stopped every
  import before the words. It now reads the latest versions (`draft: true`),
  and so does the guard that refuses a full bundle without a collection the
  database holds. Tests (`load-topic-tags.test.ts`): a hand-made tag with a
  pending draft is adopted on the draft, the import completes, the published
  tag is unchanged, a second import writes nothing; a full bundle without
  topics is refused while that tag is the only imported one.
- **"Hide vulgar and offensive words" covers the relations.**
  - *How relation examples are judged:* prepare links each collocation and
    fixed preposition example with #24's linker (the same form lookup over
    every Wörter word that links the word examples) and keeps the import keys
    of the list words in it, in order and each once, the word itself left
    out (`example.words`, a read-only JSON value: imported, in the
    fingerprint, so a Wörter change updates an unedited word and an
    editor's word stays edited). The word page judges those words by their
    current labels, as it judges the words a word example links to: a word
    is hidden when it or any of its meanings is vulgar or offensive, whatever
    its state (`HiddenWordRepository.findHiddenImportKeys`, past the public
    read, like the sentence words).
  - *What is hidden, with the option on:* a collocation whose partner or
    example holds a hidden word, or on a hidden word's own page (as the
    word's examples are); a fixed preposition's example on the same terms,
    the fixed preposition itself staying; a family member, compound or part
    that is itself hidden. With the option off, everything shows and no
    labels are read.
  - *Cost:* one read of labels per word page, only with the option on (the
    related words and the words in the examples, by import key: 74 keys for
    *Angst*, 141 for *machen* in the fixture). Storage: one `jsonb` column per relation example row and
    its version twin. The keys are fixed at import: an editor's rewritten
    example sentence keeps the old keys until it is re-linked by a Wörter
    change. The page shows no count of hidden relations (the word examples'
    "hidden" count is unchanged).
  - Tests: prepare links *Setz deinen Arsch in Bewegung!* to `Arsch|noun`;
    the field is read-only and a change to its keys updates an unedited word;
    through `WordService` with the option on (Bewegung: the Arsch example,
    the vulgar partner, family member, compound and part go, the fixed
    preposition loses its example, one lookup) and off (all shown, no
    lookup), and on *der Arsch*'s own page; `HiddenWordRepository` (word and
    meaning labels, no keys no query).
- **Merged main (#26, phrases).** My migration deleted, main merged (the
  phrase loader runs on the paged update rules; its own slug read is
  separate), types, import map and fixture regenerated (110 words with
  *leid*; 858 phrases: *die Angst* completes *jemandem Angst einjagen*, on
  the third phrase page; main's release provenance kept in the manifest),
  the migration generated again on top of #26's and patched as before
  (unused arguments; the down deletes the rows that name topic tags). On
  Postgres: main's migrations as batch 1, this one as batch 2, `pnpm seed`
  with push off, down, up, `pnpm seed`.
- **Checks** after the merge of #26, on a recreated database: `pnpm lint`
  clean, `pnpm test:unit` **2,362 passed** (249 files), `pnpm build`,
  `pnpm seed` (110 words); e2e against the production build on port 3102
  with one worker: **239 passed** (3.4 min). The seed fixture holds no vulgar
  or offensive word, so the hiding is proven by the `WordService` tests, not
  end to end. The full snapshot import was not re-run after these changes
  (see the report).

## The import as live runs it, and fix round 3

- **Import check, like the live deploy.** `vashabid_t25` recreated; main's
  migrations (push off), main's seed and main's full import with main's code
  (34 min 45 s, 1.93 GiB peak RSS: 15,033 words, 133,417 examples, 14,979
  phrases, 5 hand-made topic tags, 1,005 MB). Then this branch in place:
  migrate (3 s), seed (1 min 45 s, 1.56 GiB: the fixture's 26 new topics,
  *Essen und Trinken* adopted for `food` with a conflict), full import with
  `NODE_OPTIONS=--max-old-space-size=4096`: **27 min 38 s, 2.82 GiB peak RSS**;
  words 1,596.4 s: 14,048 updated, 985 untouched (no relations), 0
  conflicts. Stored: 50,937 collocations (12,603 weak), 543 fixed
  prepositions, 53,740 family members, 14,124 compounds, 16,324 parts, as on
  a fresh database; one open conflict (`food`); 1,349 MB. **Re-import: 2 min
  16 s, 2.73 GiB peak, every document untouched**, counts unchanged. On the
  production build against that database: *die Bewegung* shows *Setz deinen
  Arsch in Bewegung!* with the option off and not with it on (the only item
  it hides there); *die Angst* with the option on loses the family member
  *Scheißangst* (and two word examples, #24's rule); *leid* shows its main
  phrase. The peak (2.82 GiB) is past Node's default heap, so the deploy's
  4 GB heap is needed.
- **A new topic tag gets a free slug.** A Wörter topic no tag holds takes
  `headwordSlug(name)`; an editor's tag of another name holding that slug
  (published or only on a draft) made the unique index fail the import. The
  merge by name already reads every tag's latest version; a new topic now
  gets the first free `-n` against those slugs, as phrases do. A stored
  tag's slug never changes. Test at the load seam.
- **The seed leaves an adopted tag alone.** The deploy seeds every time;
  the seed rewrote a seed-listed tag's name, description and order, so once
  an editor resolved the `food` conflict, the next deploy put the seed's
  values back and reopened it. A tag with an import key is now left as it is;
  a missing seed tag is still created.
- **The migration's `down` rolls back what the import wrote on words.**
  - A word's fingerprint taken with the relations covers fields the import
    before #25 doesn't know: kept, that import counts every such word
    edited. `down` clears the fingerprints (words and their versions), so it
    adopts each word that matches Wörter again, as it does a document imported before fingerprints.
  - Found on Postgres while checking that: a topic link the import wrote
    survives `down` (the words' topic tags are older than #25), and the
    earlier import's fingerprint doesn't cover it, so when the migration
    runs again every word with Wörter topics looked edited (20 conflicts in
    the fixture). `down` now first deletes the links from a word whose
    fingerprint covers its topic tags to a tag with a Wörter import key;
    links to hand-made tags, and every link on a word the import never
    gave topics, stay.
  - Proven on Postgres with the seed fixture: main's migrations as batch 1,
    this one as batch 2, seed, down (20 links and every fingerprint gone),
    main's seed (107 words untouched, 0 conflicts, each with a fingerprint
    again), up, seed: 66 words updated with their relations and topics, 41
    untouched, 3 conflicts. Those three (*Angst*, *ängstlich*, *Angsthase*)
    are not in main's fixture, so main's seed never adopted them; main's
    full import holds every word.
  - Not rolled back: the topic tags stay with their import fields dropped,
    so when the migration runs again the merge adopts each by name as an
    edited tag and its English name (dropped too) makes an import conflict:
    27 to accept in the fixture. Going back up after a rollback without that
    review needs a fresh import.
- **Checks** after fix round 3, on a recreated database: `pnpm lint` clean,
  `pnpm test:unit` **2,367 passed** (249 files), `pnpm build`, `pnpm seed`
  (110 words); e2e against the production build on port 3102 with one
  worker: **239 passed** (3.4 min).

## What can be learned

- A field a hand-made document gains from the import (an import key by name)
  needs adopting before the usual load, with the edited flag computed against
  the incoming values; otherwise the load would create a second document.
- Links between imported documents as import keys, resolved when the page is
  read, keep the load to one pass and survive words that come and go.
- The fake Payload runs no hooks and keeps versions separately: a test of an
  editor's change must go through `payload.update`, not change the stored
  documents.
- The fake Payload accepts a null group; Postgres does not. The seed fixture
  had no relation without an example, so only the full import found it.
- The words are close to the import's memory limit: any word field that adds
  rows should be checked with a re-import of the full snapshot.

## Known follow-ups

- `sense_topics` (a topic per meaning) are not imported.
- The measured figures are stored but not shown; a later issue may use them to
  rank or filter collocations.
- Words whose collocations are all weak (1,070) show none; a later issue may
  decide to show the best of them.
