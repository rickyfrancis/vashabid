# Issue 30 Implementation Log: grammar topics from Wörter

## What was achieved

- **Wörter's 84 grammar topics replace the seed topics.** A Wörter import now
  brings every topic with Wörter's topic id as its import key and locked slug
  (`accusative`), its learning order, CEFR level, category, English and German
  title, summary, Wörter's rule name, outside links and prerequisites. The
  first batch and the share of sentences are measured figures, read-only in the
  admin. Imported topics are published as reviewed (ADR 0005).
- **Explanations are rich text with their tables.** Wörter's 103 explanations
  (Markdown, 434 tables) are converted to Lexical rich text in prepare, with
  the table feature on. Every table converts. 12 explanations keep some
  Markdown as text (emphasis that never closes in Wörter's text, such as
  `**Wolfgang **hat`); they are kept and listed on the import run as warnings,
  and printed on the console.
- **Prerequisites are relationships.** Prepare puts every topic after the
  topics it builds on, so the load links them as it creates each topic: one
  write per topic, no history rows on the first import.
- **The re-import rules apply.** Topics declare an `ImportedCollection`: the
  fingerprint covers every imported field (explanations and prerequisites
  included), the edited flag follows on every save, and update, conflict and
  archive work as for words. Grammar topics gained a lifecycle (active or
  archived); public pages show active topics only.
- **The seed scenarios are relinked**, in the import itself: words by headword
  slug, grammar topics through a fixed one-off mapping from the eight old German
  seed slugs to Wörter's topic ids; links with no match are dropped and listed
  on the run. The old seed topics are then deleted.
- **The grammar pages follow Wörter's learning design.** The list shows every
  topic on one page in learning order, each with its CEFR level, category,
  summary and the topics it builds on; the level and topic filters stay. A
  topic page shows the English and German title, the summary, the
  prerequisites as links, every explanation with its tables, outside links,
  and the learning order, category, first batch and share of sentences at a
  glance. The word ↔ grammar and scenario ↔ grammar back-links keep working.
- **The seed fixture has grammar.** Every A1 topic and relative clauses (B1),
  each with its prerequisites: 32 topics. A small seed carries the old seed
  topics' related words and topic tags over to the Wörter topics on the same
  subject, so the back-links have data.

## How it was implemented

- **prepare** (`prepare-grammar-topics.ts`): one query on `grammar_topics` in
  learning order and one on `grammar_explanations` (`topic_id`, `sort`,
  `text_md` only, so the explanations' source, title, link and license cannot
  leak). `prerequisitesFirst` orders topics depth-first by prerequisite; an
  unknown prerequisite or a cycle stops prepare. `selectGrammarSubset` picks
  the fixture's topics and closes the set over prerequisites.
- **Markdown → rich text** (`grammar-explanations.ts`): Payload's
  `convertMarkdownToLexical` with an editor config built by
  `editorConfigFactory.fromFeatures` from the grammar explanation editor's own
  features (`grammarExplanationRichTextFeatures`: the learner features plus
  `EXPERIMENTAL_TableFeature`). Prepare has no Payload config, so the config is
  a stub and the link feature gets no collections (Markdown has no internal
  links); the node set is the same as the field's. The value goes through JSON,
  so it is exactly what a bundle file or the database gives back. The check
  compares the rows with text of every GFM table with the table rows in the
  rich text (Wörter's empty header rows `| | |` are dropped by the converter
  and lose nothing), and looks for Markdown left as text (`**`, `__`, `![`,
  block markers at the start of a block). A conversion that throws keeps the
  text as plain paragraphs, listed.
- **load** (`grammar-topics.ts`): `importedGrammarTopics(topicIDs)` declares the
  topic's create data, update data and `importedValues`; prerequisites are
  written and fingerprinted as the stored ids they point at, so the save hook
  needs no import key map. `loadImportedCollection` got an optional `ids` map
  it fills as rows load, which the declaration resolves prerequisites from.
  The run's new `warnings` list (`kind`, title, link to the document, message)
  collects the conversion warnings. A collection the bundle has nothing for and
  the import did nothing to is left out of the run's counts.
- **Seed replacement** (`seed-replacement.ts`): `loadReplacingSeedContent`
  reads every scenario's links before the old seed words are deleted (Postgres
  drops their relationship rows), then loads the bundle, then relinks in an
  `afterLoad` step of `loadBundle` so its warnings land on the same run.
- **Collection**: `name` is the German title; new `englishTitle` (the admin
  title), `order` (default sort), `category`, `summary` (replaces the German
  one-line `shortRule`), `rule`, `prerequisites` (never the topic itself),
  `links`, `english.explanations` (an array of rich text with tables, replacing
  the single `english.explanation`), the measured figures, the import key, the
  bookkeeping fields and the edited flag hook. Publishing needs a German and
  English title, a summary and one explanation with text.
- **Pages**: list and search queries `select` only the fields they show, so the
  explanations (several MB for 84 topics) are not loaded; search matches
  titles, category and summary, not the long explanations. Tables render
  through Payload's `RichText`; on a phone a wide table scrolls inside its
  panel.
- **Migration** (generated after merging main, hand-edited): `short_rule` is
  renamed to `summary`, a stored English explanation becomes the first of the
  explanations, the English title is filled from the German one; `down`
  restores both and removes import run rows the old enums cannot hold.

## Tests added or updated

- `prepare-grammar-topics.test.ts` (tiny Wörter database with the real
  `grammar_topics` and `grammar_explanations` columns, `test-support/
  worter-grammar.ts`): topic fields and import keys, explanations as rich text
  with tables in order, no attribution copied, a ragged table and leftover
  Markdown listed, an empty header row not listed, prerequisites first, an
  unknown prerequisite and a cycle stop prepare, the fixture subset with its
  prerequisites and an unknown extra topic.
- `load-grammar-topics.test.ts` (fake Payload with versions): first import with
  prerequisites linked and one write per topic, run counts and warnings, repeat
  untouched, unedited change updated (Bangla and slug kept), edited → conflict,
  dropped → archived.
- `seed-replacement.test.ts`: the mapping, the relink (words by slug, grammar
  by mapping, other links kept), dropped links listed, old seed words and
  topics replaced (no imported or hand-written ones), no change the second time.
- `grammar-topics-collection.test.ts`, `import-runs-collection.test.ts`,
  `import-conflicts-collection.test.ts`, `migrations.test.ts` (issue 30),
  `cli-args.test.ts` (fixture subset, warnings in the summary),
  `seedFixtureWords.test.ts`, new `seedGrammarTopicLinks.test.ts`
  (`seedGrammarTopics` and its test are gone).
- Grammar service, repository, browse and detail components, metadata, search
  repository and search page tests follow the new view models.
- E2E: `grammar-browse` and `grammar-detail` rewritten for the fixture's topics
  (learning order, levels, prerequisites, tables, measured figures, back-links,
  a wide table on a phone); `search`, `scenario-detail` and `feedback` use the
  new slugs; `admin` checks the run's warnings and that the measured figures
  cannot be written. The grammar Bangla e2e checks are gone: imported topics
  have no Bangla.

## Verification

- **Full import of the snapshot** (`WORTER_DB_PATH` at the coordination
  snapshot) into a database of its own, set up as main left it: the ten old
  seed words, the eight old seed topics and the eight seed scenarios linked to
  them. After merging #27, `pnpm import:worter`: 15,033 words, 151 batches, 84
  grammar topics and the CEFR milestones created in 4 min 44 s (load; 4 min
  48 s wall time). (Before the merge, with a production build running
  alongside: 7 min 54 s.) The run lists the 12 explanations with leftover
  Markdown and no scenario link warnings: all 22 scenario word links (der
  Termin, das Brot, essen, …) and 19 grammar links (`articles`, `accusative`,
  `perfekt-haben` and `perfekt-sein`, …) point at imported documents; no old
  seed word or topic is left. 84 version rows, one per topic; 84 distinct
  fingerprints; none edited.
- **Re-import of the same bundle** (`pnpm import:worter:load`): everything
  untouched (15,033 words, 151 batches, 84 topics, the milestones) in 6.0 s
  (9.2 s wall time), no new version row, no scenario written. The snapshot's
  SHA-256 was the same before and after.
- **Seed on a fresh database**: 32 topics created through Payload's validation
  (tables included); a second `pnpm seed` leaves all 32 untouched, so the rich
  text hashes the same after a round trip through Postgres.
- **Migration** on Postgres: main's migrations as batch 1, a topic in the old
  shape (short rule, one English explanation, a version row), this migration as
  batch 2 (summary kept, the explanation moved into the explanations in both
  tables, English title filled), down (short rule and explanation back), up
  again, then `pnpm seed` with push off (the old-shape `der-akkusativ` topic is
  replaced). Regenerated on top of #27's migration after merging main, with
  the same hand edits, and checked again the same way (main with #27 as batch
  1, this one as batch 2, down, up, seed with push off).
- **Admin**: a topic's explanations open in the editor with their tables; the
  first batch and the share of sentences are read-only.
- `pnpm run ci` and the e2e suite the way GitHub CI runs it: see the report.

## Review round 1

- **Edits during the import were lost.** The relink rewrote each scenario's
  links from a snapshot taken before the load, so a link an editor added during
  the run disappeared, even on a scenario without old seed links. Now only
  scenarios that linked to old seed documents are touched, and each old link
  is replaced in the scenario's current links, read right before the write
  (the #18 rule). Links to old seed words, which their deletion already
  dropped, go back where they were.
- **Published scenarios with a draft lost their links.** Only the draft was
  relinked, and deleting the old seed content dropped the published version's
  links. Now the draft is relinked as a draft and the published version
  through the database adapter, which leaves the draft unpublished (the Local
  API's update would publish it). The fake Payload gained the adapter's
  `updateOne` (writes the stored document, no version row).
- **Search cards claimed "a starting point".** Search does not load
  prerequisites; a card's prerequisites are now `null` there and the card says
  nothing about them.
- Tests: `seed-replacement.test.ts` (an editor's link added mid-import, in the
  state Postgres leaves after the old words' cascade; a scenario without old
  links never written; a versioned scenario with a pending draft), grammar
  `service.test.ts` and `search-page-content.test.tsx` (no prerequisite claim
  on search cards).
- Merged #20 (gender rules, word forms); the migration was regenerated on top
  of #20's with the same hand edits and verified again on Postgres, this time
  including the version table's explanation copy.

## What can be learned

- Payload's Markdown converter needs an editor config but not a running
  Payload: `editorConfigFactory.fromFeatures` with a stub config works, as long
  as no feature validates collections against it (the link feature does, so
  prepare passes it none).
- A converter can succeed and still be wrong: the useful check was comparing
  structure (table rows) with the source, not catching exceptions. The real
  data's only problems were in Wörter's Markdown itself.
- A self-relation needs ordering, not a second pass: topological order lets
  every topic be created with its prerequisites, which keeps the first import
  at one version row per document.
- A grid item's default `min-width: auto` beats `overflow-x: auto` inside it;
  only the browser test on a phone-sized viewport caught the wide tables.
- `generate:importmap` matters for editor features: without the table
  feature's client component the admin editor would not load.
- An automated writer that relinks must decide on a fresh copy and write only
  what it owns (the old links), not a snapshot of the whole field; and with
  drafts, "published" and "draft" are two documents to fix, which the Local
  API cannot address separately.

## Known follow-ups

- Grammar examples (#31), exercises (#32) and mistakes (#33) attach to these
  topics; the old `examples` and `commonMistakes` fields stay for editors until
  then.
- The seed fixture's words are batch 1, so most seed scenario word links
  (der Termin, das Brot, …) are still dropped in development; the full import
  relinks them.
- The 12 explanations with leftover Markdown should be fixed in Wörter (or by
  hand in the admin).
- Grammar topics have no Bangla yet; Bangla gating is covered by unit tests.
