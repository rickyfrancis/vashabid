# Issue 31 Implementation Log: grammar examples and "grammar in this sentence"

## What was achieved

- **Grammar and vocabulary meet in sentences.** Every grammar topic page has
  an **Examples** section with the topic's 10 example sentences from Wörter,
  in Wörter's order, each with its English translation and, where Wörter has
  one (664 of 840), a recording; the German is marked `lang="de"`.
- **Grammar in this sentence.** Every example on a word page (and every news
  sentence) lists the grammar topics Wörter finds in it, in learning order, as
  links to the topic pages (*gehen*'s "Sind sie gegangen?": Yes/no questions,
  Perfekt with sein). English and Bangla UI.
- **The Examples collection's owner is now "word or grammar topic"**: exactly
  one of the two, checked on save (neither or both is refused with a message
  on both fields). A grammar example has no word, no meaning and no news
  article.
- **"Grammar topics in it"** is a has-many relationship on every example,
  indexed, so a topic's sentences are one indexed query (the grammar path's
  ready topics, #39, count them). A grammar example carries its own topic in
  it, so the one field answers "every sentence with this topic".
- **Measured figure**: a grammar example's `min_batch` is kept as
  `scores.allWordsMaxBatch` ("All words' highest batch", read-only, written
  only by the import). See "What `min_batch` measures" below.
- **Admin**: the examples list shows a *Grammar topic* column next to *Word*
  (the owner shows as the word or the topic) and filters by grammar topic and
  by grammar topics in it.
- **Re-import rules apply** unchanged: grammar examples have an import key
  (the topic id and the German sentence), and the owner topic, the grammar
  topics in it and the new figure are imported (fingerprinted) fields.
- **The seed fixture** brings its 32 topics' 320 grammar examples, and its
  word examples their grammar topics (labels to topics outside the fixture are
  left out).

## How it was implemented

- **Own modules, registered in one line each**:
  - prepare: `grammar-examples-prepare.ts` with `readGrammarExamples` (one
    query on `grammar_examples`) and `readExampleGrammar` (one query on
    `example_grammar`, grouped in memory by Wörter's example id). `prepare.ts`
    appends the grammar examples to the `examples` list and hands the labels
    to `readExamples`, which now reads Wörter's example id.
  - load: `example-grammar.ts` (the owner topic and the topics in it as the
    stored ids of the topics loaded before, and their plain values for the
    fingerprint), spread into `importedExamples`. Grammar examples are in the
    same bundle collection as word examples (`examples`), so one
    `loadImportedCollection` sees every stored example and archives only what
    the bundle no longer has; a split list would have archived each other's.
  - collection: `collections/examples/grammar-fields.ts` (the owner field and
    its check, the topics in it, the figure), placed in `Examples.ts`.
  - word page: `example-grammar-view-model.ts` (`toExampleGrammarTopics`) and
    the `ExampleGrammarTopics` component, one field and one line each in the
    examples view model and section.
  - topic page: `src/features/grammar/examples/` (repository, view model,
    section), one repository more on `GrammarService`.
- **Import key** of a grammar example: the topic id and the German sentence
  (`noun-gender|Wer ist das Mädchen da?`). The same sentence twice in one
  topic stops prepare; one sentence in two topics is two examples. The
  example kind comes from `source` as #23 maps it (`exampleKindOfSource`,
  shared now): all 840 are Tatoeba, so learner sentences; an unknown source
  stops prepare.
- **Left out** (spec #15): `source_id` and the recording's license, author and
  attribution link, as #23 did.
- **Labels in prepare**: each example's topics in learning order (the
  topics' `sort`), each once. Only the bundle's topics are kept, so a subset
  points only at topics it loads; a label naming a topic Wörter lacks stops
  prepare. In load a topic that is not stored stops the load, as a missing
  word does.
- **Fingerprint**: the three new fields join the imported values. An example
  stored before #31 recorded #23's fields only (#61): it stays untouched
  when Wörter finds no grammar topic in it, and is updated (not a conflict)
  when it does, because a field the fingerprint does not cover only counts
  when it holds something.
- **Word page read**: still one query for a word's examples, now at depth 1
  with `populate` of each topic's slug and titles only (`findPublished` passes
  `populate` through); with access applied, a topic the reader may not see
  stays an id and is left out.
- **Topic page read**: one query for the topic's own active, published
  examples (`grammarTopic` equals the topic), sorted by order.
- **The topics in an example are a labelled group of links, not a nested
  list**, so a list of examples stays one list item per example (#23's e2e
  counts them).
- **The topics' hand-written embedded `examples`** (the "German examples"
  section, Vashabid-written, with Bangla explanations) are kept as they are:
  imported topics have none, so a topic page shows only the new Examples
  section; moving them into the collection is a follow-up.

## What `min_batch` measures

Compared on the snapshot's 64 grammar examples that are also word examples
(same Tatoeba id and sentence): `min_batch` is never below the word example's
`max_batch` (the other words' highest batch) and never above
max(`max_batch`, the word's own batch). It equals that maximum in 40; in the
other 24 the word's own batch is higher than `min_batch`, because Wörter links
the word's token to a more frequent word (*Liebe* in "Weißt du, was Liebe
ist?" counts as batch 2, the headword *Liebe* is batch 3): in 12 of them
`min_batch` is `max_batch`, in 12 it lies between the two. So it is the highest batch of **all** the
sentence's words: from that batch on every word is known. That is not the i+1
"other words" figure, so it is its own field, `scores.allWordsMaxBatch`, next
to `otherWordsMaxBatch` and `unknownWords` (which grammar examples don't have).

## Tests added or updated

- `prepare-grammar-examples.test.ts` (the snapshot's real `grammar_examples`
  and `example_grammar` tables in `test-support/worter-grammar-examples.ts`):
  every field kept and Wörter's order; attribution and source id left out;
  the subset and the manifest count; unknown source; unknown topic; the same
  sentence twice; labels in learning order and once; a subset's labels;
  a label naming an unknown topic.
- `load-grammar-examples.test.ts` (fake Payload): first import (owned by the
  topic, no word, fingerprinted fields), a word example's topics, repeat
  import untouched (also as Postgres returns relationships), a relabel updates
  an unedited example, an editor's relabel is a conflict, an example stored
  before #31 (untouched, or updated when labelled), a missing topic stops the
  load (owner and label).
- `examples-grammar-collection.test.ts`: the owner field and its check, the
  indexed has-many topics, list filters and columns, the read-only figure, the
  edited flag.
- `example-grammar-view-model.test.ts` (WordService seam), `example-repository.test.ts`,
  `example-grammar-topics.test.tsx` (links, news sentences, Bangla);
  `grammar/examples/view-model.test.ts` (GrammarService seam),
  `repository.test.ts`, `grammar-topic-examples.test.tsx` (order, `lang`,
  translation, recording, Bangla).
- `seedFixtureWords.test.ts`: the fixture's topics bring 10 examples each in
  order, and labelled word examples point at fixture topics.
- #23's tests adapted: the new fields in exact shapes, `word` no longer
  required.
- E2E `grammar-examples.spec.ts`: *noun-gender*'s 10 sentences in order with
  translation, `lang` and recording; *gehen*'s "Sind sie gegangen?" lists its
  two topics and the link opens *Perfekt with sein* with its 10 examples;
  both in the Bangla UI; the admin list filtered by grammar topic (column and
  filter builder), and an example with neither or both owners refused over
  REST.

## Verification

MEASUREMENTS

## What can be learned

- Two lists in a bundle that feed one Payload collection would each archive
  the other's documents: keep one bundle list per collection, however many
  Wörter tables feed it.
- A measured figure's name in Wörter (`min_batch`) says little; comparing it
  with a known figure on the rows both tables share settled what it is.
- A nested list inside a list item changes every "count the items" check
  downstream; a labelled group keeps the outer list as it was.

## Known follow-ups

- **#24 (token links)**: whichever merges second makes grammar examples get
  token links too and fall under the hide rule (#35). Today a topic page's
  examples have no word to judge "vulgar or offensive" by, so they are never
  hidden.
- **#39 (grammar path)**: "ready" counts a topic's sentences through the
  indexed `grammarTopics` relationship (`examples_rels_grammar_topics_id_idx`).
- The topics' embedded hand-written examples could move into the collection
  (as #23 did for words), with their Bangla explanations.
- Bangla translations of grammar examples are later fields.
