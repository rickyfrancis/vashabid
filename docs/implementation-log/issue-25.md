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

## Verification

VERIFICATION

## What can be learned

- A field a hand-made document gains from the import (an import key by name)
  needs adopting before the usual load, with the edited flag computed against
  the incoming values; otherwise the load would create a second document.
- Links between imported documents as import keys, resolved when the page is
  read, keep the load to one pass and survive words that come and go.
- The fake Payload runs no hooks and keeps versions separately: a test of an
  editor's change must go through `payload.update`, not change the stored
  documents.

## Known follow-ups

- `sense_topics` (a topic per meaning) are not imported.
- The measured figures are stored but not shown; a later issue may use them to
  rank or filter collocations.
- Words whose collocations are all weak (1,070) show none; a later issue may
  decide to show the best of them.
