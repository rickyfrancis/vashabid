# Issue 22 Implementation Log: meanings with synonyms and antonyms

## What was achieved

- **A word's meanings are structured, imported, editable and shown.** Each of
  Wörter's senses becomes a **meaning** of its word, in Wörter's order: German
  definition, English terms (most common first) and gloss, qualifier, usage
  labels (#16's values; prepare stops on an unknown one) and homograph.
- **Every meaning has a fixed meaning id** that examples (#23) and synonyms
  point at. It is derived in prepare from a stable key of the sense, kept by
  the admin on every reorder and rewrite, and the same across Wörter versions
  as long as the sense keeps its dictionary sense number.
- **Synonyms and antonyms** per meaning and of the word as a whole (Wörter's
  `synonyms` table: 205,579 rows), with usage labels, Wörter's flagged mark and
  the list word the term is; plus the word's top synonyms and antonyms
  (Wörter's short lists on `words`). Synonyms that are published list words
  link to their pages; the others are plain terms.
- **The word page** shows a "Meanings" section: each meaning numbered, with its
  usage labels, homograph and qualifier, German definition, English terms and
  gloss, and its synonyms and antonyms; then the top synonyms and antonyms and
  the word-level synonyms ("More synonyms"). English and Bangla UI.
- **The admin** has a Meanings tab: the meanings (meaning id read-only), the
  synonyms and antonyms (each with the meaning id it belongs to) and the top
  synonyms and antonyms.
- **The re-import rules apply** to the new fields: they are imported fields of
  the word, so they are in its fingerprint; a Wörter change updates an
  unedited word, an editor's reorder or rewrite makes it edited and a later
  Wörter change an import conflict.
- `english.meanings` (#17) still holds the word-level English terms, so search,
  the translator and the cards work as before; words without English terms
  keep their empty state.

## How it was implemented

- **Own modules, registered in one line each.** Prepare reads `senses`,
  `synonyms` and the top lists in `meanings-prepare.ts` (called once from
  `prepareBundle`); the prepared types and the Payload mapping and fingerprint
  projection are in `meanings.ts` (spread into `words.ts`); the meaning id in
  `meaning-ids.ts`. The fields and the id hook are in
  `collections/words/meanings.ts` (one tab and one hook in `Words.ts`); the
  view model in `src/features/words/meanings-view-model.ts`; the page section in
  `word-meanings.tsx`.
- **Meaning id.** `meaningIdsOf(wordImportKey, senses)` hashes (SHA-256, first
  16 hex) the sense's stable key: the word's import key, the dictionary it came
  from (`source`), its homograph and that dictionary's sense number
  (`source_sense`, Wiktionary's "[4]"). Neither Wörter's row id nor the
  position is used: both change between Wörter versions. The sense number
  survives a reorder and a rewrite of the definition. English Wiktionary's
  senses (10,721) have no number; they are keyed by their content (definition,
  English, gloss, qualifier), so their id holds while the content does. Senses
  with the same key (Wiktionary's "[1]" split into 1a/1b without new numbers:
  2 such groups; 28 groups of identical content) are told apart by their order among those senses. Hashing keeps
  the provenance (`wiktionary-de`, the sense number) out of the bundle. On the
  snapshot all 45,483 ids are unique. #23 can call `meaningIdsOf` for its
  examples' `sense_id`.
- **Kept in the admin.** `keepMeaningIDs` (beforeChange, before the edited flag
  hook) gives each meaning row whose row id the stored word has its stored
  meaning id back, whatever the save sent, and gives a meaning without one (an
  editor's new meaning, a word written in Vashabid) a fresh random id. The
  import's rows carry their ids and keep them.
- **Synonyms are one word-level list pointing at meaning ids**, not nested in
  the meanings. The nested version failed on a real `pnpm seed`: Payload's
  Postgres adapter writes the array row's uuid into the integer `parent_id` of
  a many-valued select two arrays deep in the versions table
  (`_words_v_version_meanings_synonyms_usage_labels`). The flat list also
  matches the spec, where synonyms point at meaning ids. A synonym whose
  meaning id names no meaning (none, or one an editor removed) is shown as
  word-level, so none is lost.
- **Links by import key, resolved on the page.** Prepare stores the import key
  of the synonym's list word (`term_word_id` → that word's lemma|part of
  speech), even for words outside the prepared batches. The word page looks the
  keys up once (`findLinkedWords`: published, active, slug only) and links only
  those; the word itself is never linked. A relationship field could not be
  filled at load: the targets are words of the same collection, often created
  later in the same run, and a second pass would write a second version row
  for most words on the first import.
- **Fingerprint and words imported before #22.** The projection
  (`importedMeaningValues`) leaves the meaning fields out while they are empty,
  so the fingerprints #18 stored still match a word without meanings; the next
  import adds the meanings as an ordinary update, not a conflict.
- **Light lists.** A word now has up to 42 meanings and 244 synonyms. Every
  word query except the word page (lists, the home cards, related words,
  search, the translator's index of all words) leaves the meaning fields out
  with Payload's `select` (`withoutMeaningFields`).
- **Migration** generated after merging main (no new migration there): purely
  additive (14 tables, 10 enums, indexes on the meaning ids).

## Tests added or updated

- `src/lib/worter-import/prepare-meanings.test.ts` (tiny Wörter database with
  the snapshot's real `senses` and `synonyms` tables, now in
  `test-support/worter-database.ts`): meanings in Wörter's order with every
  field, homograph and qualifier, kebab-case and unknown usage labels; meaning
  ids (unique, kept on reorder with new row ids, kept on rewrite, content-keyed
  without a sense number, duplicates, homographs, two words), no provenance;
  synonyms pointing at meaning ids, word-level ones, Wörter's order, links
  outside the batches, top synonyms and antonyms, unknown usage, no sources.
- `load-meanings.test.ts` (fake Payload with versions): the stored fields; a
  word as Postgres returns it untouched; an unedited change updated with ids
  kept; an editor's reorder → edited → conflict with the incoming meanings; a
  word imported before meanings updated, not a conflict.
- `src/lib/payload/words-meanings-collection.test.ts`: the fields (meaning id
  read-only), no many-valued select two arrays deep, ids kept on reorder and
  rewrite, a save cannot change or drop a kept id, new meanings get ids, a
  reorder makes an imported word edited.
- `src/features/words/meanings-view-model.test.ts` (WordService with in-memory
  repositories): meanings in order, links only to published list words and not
  to the word itself, synonyms of a removed meaning as word-level, no lookup
  without synonyms.
- `word-meanings.test.tsx` and `detail-page-content.test.tsx`: the section.
- `repository.test.ts` (words and search): list queries leave the meaning
  fields out. `prepare.test.ts`, `words-collection.test.ts` (tab list),
  `migrations.test.ts` (issue 22).
- E2E `word-meanings.spec.ts`: *machen*'s meanings in Wörter's order with the
  usage label on the fifth; *tun* linked, *erledigen* (outside the fixture)
  plain, *machen* linked from *tun*'s top synonyms; an admin reorders the two
  meanings of a word of its own in the admin UI and the ids follow the rows.
  `word-detail.spec.ts` adapted (the English terms list by its exact name).

## Verification

After review round 1 and the merges of #27, #20 and #30:

- **Full import** of the coordination snapshot (`WORTER_DB_PATH`) into a
  database of its own (push on): 30 gender rules, 15,033 words, 151 batches,
  84 grammar topics and the CEFR milestones created in **13 min 15 s** (load;
  13 min 28 s wall, 1.16 GB peak; 11 min 13 s after #20, 9 min 38 s after #27;
  other workers shared the machine). Stored: 45,483 meanings, 205,579 synonyms
  and antonyms, 66,686 top synonyms and antonyms; 15,033 version rows (one per
  word); 0 edited.
- **Re-import** of the same snapshot: everything untouched in **27.0 s** (36 s
  wall, 2.25 GB peak: every word is read with its meanings and forms to hash
  it); no new version rows; 0 edited. The snapshot's SHA-256 was the same
  before and after.
- **Seed fixture** regenerated from the pinned release: 104 words, 759
  meanings, 2,071 synonyms. A repeat `pnpm seed` leaves all 104 untouched.
- **Migration** (regenerated on top of #30's): main's migrations as batch 1,
  this one as batch 2, then down (only the new tables go), up again, and
  `pnpm seed` with push off.
- `pnpm run ci` on a freshly created database: lint clean, 115 files / 1,351
  unit tests passed, build passed, seed passed (104 words); the local e2e step
  (on `next dev` with parallel workers) had 51 failures, navigation timeouts
  and URLs not reached in time across most specs, 90 passed. The e2e suite the
  way GitHub CI runs it (production build, `pnpm start`, one worker, port
  3101, fresh database and seed): **141 passed**.

## Review round 1 and the merges of #27, #20 and #30

- **A duplicated meaning stole its original's id.** Payload's "Duplicate"
  copies a row with its fields under a new row id; with the copy moved above
  the original, the first-occurrence-wins loop gave the copy the stored id and
  the original a new one, so the synonyms followed the copy. `keepMeaningIDs`
  now reserves every stored id for the row that owns it (by row id) before any
  other row is given one; a copy gets a fresh id wherever it sits. Collection
  test and the admin e2e (duplicate, move up, save).
- **Word-level antonyms were shown as synonyms.** An antonym without a meaning
  (an editor's, or one whose meaning was deleted) landed among the word-level
  synonyms. The view model now keeps word-level synonyms and antonyms apart
  (`wordSynonyms: { antonyms, synonyms }`) and the page has "More antonyms".
- **Merged origin/main (#27)**: the migration was deleted and regenerated on top
  of #27's; the seed fixture (now with batches and CEFR milestones), types and
  import map regenerated. The load tests use #27's `preparedBundle`; the
  "imported before meanings" test now takes #27's projection (identity and
  measured figures) as the earlier fingerprint.
- **Merged origin/main (#20)**: migration deleted and regenerated on top of
  #20's; seed fixture (now 104 words and 30 gender rules), types and import map
  regenerated. #20 made the test Wörter database generic (`insertRow` over a
  tables argument); `senses` and `synonyms` joined it with defaults for their
  NOT NULL columns, so the meaning tests kept their shape. #20 grows the word's
  imported fields the same way as #22 (empty fields left out of the
  fingerprint, `unlessEmpty`). The word page shows the meanings, then #20's
  forms sections; `WordService` takes the gender rule repository, then the
  linked-word repository.
- **Merged origin/main (#30)**: migration deleted and regenerated on top of
  #30's; seed fixture (now with 32 grammar topics), types and import map
  regenerated. #30 had added the same `select` option to `findPublished`'s
  options; the merge kept both declarations, which only the type check (the
  build) caught; one stays.

## What can be learned

- Payload cannot store a many-valued select (or, likely, any `hasMany` scalar
  table) inside an array inside an array when versions are on; it only shows on
  a real Postgres write. A field test now guards the shape.
- A new imported field on an existing collection changes the fingerprint
  projection; leaving empty fields out keeps stored fingerprints valid without
  a data migration. Other workers adding word fields need the same.
- A link to a document of the same collection cannot be a relationship filled
  at load without a second write; an import key resolved at read time is
  simpler and turns "not a list word (here)" into a plain term for free.
- `getByRole(..., { name })` matches substrings: "Meanings" also finds
  "Dictionary meanings"; use `exact: true`.

## Known follow-ups

- Editors type a synonym's meaning id by hand; #23's meaning picker for
  examples could serve synonyms too.
- Wörter's `sense_topics` (topics per meaning) are not imported here.
- `linkedWord` is a text import key; an editor who wants to link a synonym has
  to know the target's lemma|part of speech.
