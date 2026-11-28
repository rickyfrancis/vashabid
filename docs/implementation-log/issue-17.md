# Issue 17 Implementation Log: Wörter import of word identity, import run and seed fixture

## What was achieved

- **The first end-to-end path from Wörter to a word page.** A Wörter import reads
  the Wörter database and puts every word on Vashabid's word pages, with the
  identity fields only: headword, lemma, part of speech, CEFR level with the
  **estimated CEFR level** flag, English terms, usage labels, a noun's gender,
  rank and batch, keyed by the **import key** (lemma + part of speech).
- **Two interfaces, as spec #15 sets them.** `prepareBundle` turns a Wörter
  database into a **prepared bundle** (a directory with `manifest.json` and one
  `words.json`); `loadBundle` writes a bundle through Payload's Local API and
  returns the **import run**. A later issue adds a collection with one key in
  `PreparedCollections`, one reader in prepare and one loader in `load.ts`.
- **The full import works.** Against the pinned release it creates 15,033
  published words in 6 min 37 s (load only; 404 s wall time including Payload's
  start and prepare, which takes under 0.1 s). A repeat load leaves all 15,033
  untouched in 3.5 s. Each word has exactly one version row and the import run
  records the counts.
- **The pinned release is downloaded and checked.** `release.ts` pins
  `db-2026-11-28-examples-cefr` and the SHA-256 of its `worter.db.gz`. The real
  download (through the GitHub API, with `GITHUB_TOKEN` or the `gh` CLI's token)
  passed the check; the unpacked file is byte-identical to the coordination
  snapshot. `WORTER_DB_PATH` points at a local file instead.
- **The Wörter database is never changed.** It is opened with `node:sqlite` in
  read-only mode; the snapshot's SHA-256 was the same before and after every
  run.
- **Import runs** are a read-only collection (admin group "Wörter import"):
  Wörter version, source SHA-256, start, finish, duration and counts per
  collection, already in the shape #18 fills (in bundle, created, updated,
  archived, untouched, conflicts).
- **`pnpm seed` loads the seed fixture.** Batch 1 (ranks 1–100) plus *das Okay*
  (rank 529, batch 6, no English terms) is checked in at
  `src/lib/worter-import/fixture/` and loaded through the same `loadBundle`. The
  ten hand-written seed words are deleted by their fixed slugs. Seed grammar
  topics and scenarios keep the word links whose slug exists among the fixture
  words (only *machen*) and print the 33 dropped links.
- **Word pages show the measured figures.** Browse cards show "Rank 81 · Batch 1",
  the word page lists rank and batch at a glance, and the CEFR badge carries a
  small "est." (title "Estimated CEFR level") where Wörter estimated the level.
  Words without English terms (379 in Wörter) are shown too: their cards say
  "No meaning in your support language yet." and their page shows an empty
  meaning state. The browse list is in rank order. The admin list shows rank and batch and
  opens in rank order; rank, batch and the import key are read-only.
- **Commands:** `import:worter`, `import:worter:prepare [--out <dir>]`,
  `import:worter:load <bundle>`, `import:worter:fixture`. Bundles and downloads
  go to the git-ignored `.worter-import/`.

## How it was implemented

- **prepare** (`src/lib/worter-import/prepare.ts`) reads one query from `words`
  in rank order and maps each row: `pos` and `usage` to kebab-case values (an
  unknown one stops prepare), `cefr_source = 'estimated_from_rank'` to the
  estimated flag, the JSON list `english` to trimmed, de-duplicated terms,
  `gender` m/f/n to der/die/das for nouns. Nothing else is read, so sources,
  overrides, provenance (`ipa_source`, `cefr_source`) and review notes cannot
  leak. Slugs are derived over all words before the batch filter, so the
  fixture's slugs are the full import's slugs: the headword in the existing
  style with ä/ö/ü/ß spelt out (`der-mann`, `das-maedchen`); a later word with a
  taken slug gets its part of speech (`sein-article-determiner`, and spelling
  twins such as *der Spass* → `der-spass-noun`).
- **source** (`source.ts`) resolves `WORTER_DB_PATH` first (its own hash, version
  `local:<12 hex>`), else the cached archive if its hash still matches, else
  downloads release → asset through `api.github.com` with
  `accept: application/octet-stream` and checks the SHA-256. The database is
  unpacked from the verified archive on every run (under a second), never reused
  from the cache, through a `.partial` file and a rename, so a failed run leaves
  no database behind.
- **load** (`load.ts`) reads the stored import keys once (one paginated `find`
  with `select`), then per word either counts it untouched or creates it with
  `draft: false`, `overrideAccess: true` and `context: { worterImport: true }`.
  After the collection a count check re-reads the import keys and stops if any
  bundle row is missing. The run is written last, with the times from an
  injectable clock.
- **The import's context flag.** `createPublicationValidationHook` (shared by all
  content collections) returns early for `worterImport`: imported content counts
  as reviewed (ADR 0005). For the same reason `english.meanings` lost its
  field-level `required`/`minRows`; 379 Wörter words have no English term and
  must still be published. An editor's publish still needs a meaning, because the
  publication hook still checks it.
- **English terms** go into the existing `english.meanings` rows, most common
  first. Every reader (pages, search, translator, home) already uses them; the
  per-meaning model of spec #15 comes with the meanings issue.
- **Words without English terms** map to every word view model with English
  support `null` (`WordSupportViewModel`; grammar and scenario lines keep the
  strict `LearnerSupportViewModel`). `SupportSnippet` then says there is no
  meaning yet instead of claiming English is shown; the word page shows an empty
  meaning state; the page description uses a message without a meaning.
- **Measured figures are read-only** through `admin.readOnly` and field access
  `create`/`update` that return `false`; the import passes `overrideAccess`.
  Import runs deny create, update and delete to everyone and allow reads to
  admins and editors.
- **The migration** was generated after merging main (no new migration there) and
  is purely additive. The generated `down` dropped the locked-documents foreign
  key after `DROP TABLE … CASCADE` had already removed it; it now drops the key
  first. Verified on Postgres: main's migrations as batch 1, this one as batch 2,
  then down, then up, then `pnpm seed` with push off.

## Tests added or updated

- `src/lib/worter-import/prepare.test.ts` (tiny Wörter database built in the
  test from the snapshot's real `words` schema, plus `sources` and `overrides`):
  identity fields and import keys, estimated CEFR flag, usage labels and an
  unknown one, shared-headword and umlaut slugs, byte-identical database after
  prepare, manifest, nothing left-out copied, batch subset with full-import slugs.
- `bundle-files.test.ts`: one file per collection plus the manifest, round trip,
  a bundle whose rows don't match its manifest is refused.
- `source.test.ts` (injected fetch): the pinned release config, download with the
  token and a right hash, a wrong hash stops and leaves no database, cached
  download not fetched again, missing token, `WORTER_DB_PATH`.
- `load.test.ts` (the seed tests' fake Payload, now shared as
  `src/lib/payload/seed/test-support/fake-payload.ts`): published as reviewed with
  identity fields, Local API with access overridden and the context flag, the
  import run, a repeat load changes nothing, one create and no update per word,
  the count check.
- `cli-args.test.ts`, `replace-seed-words.test.ts`,
  `src/lib/payload/seed/seedFixtureWords.test.ts` (loads the checked-in fixture).
- `seedGrammarTopics.test.ts`, `seedScenarios.test.ts`: keep the links to
  fixture words and report the dropped ones (replacing "fails loudly when a word
  is missing").
- `words-collection.test.ts`, new `import-runs-collection.test.ts`,
  `migrations.test.ts` (issue 17 section).
- Words view models, repository and components: rank, batch, estimated CEFR, rank
  order.
- Review round 1: `source.test.ts` (a changed unpacked database and a changed
  archive in the cache), `prepare.test.ts` (extra fixture words by import key),
  word service, `SupportSnippet`, detail page and metadata tests for a word
  without English terms.
- E2E: every spec that used the old seed words now uses batch 1 (*der Mann*,
  *machen*, *lassen*, *ihr*); new specs for rank order, rank, batch, the
  estimated mark, closed import runs, and *das Okay*'s browse card, page,
  search result and translator card. `seedWords` and its data are gone.

## Verification

- Full import against the snapshot (`WORTER_DB_PATH`): 15,033 words, all
  published, 15,033 distinct import keys and slugs, 7,334 estimated levels,
  batches 1–151, 15,033 version rows (one per word), one import run with
  `words: 15033 in bundle, 15033 created`. Repeat load: 15,033 untouched.
- `pnpm run ci` on a freshly created database: see the report for the counts.

## What can be learned

- Payload has no "create without a version": a drafts-enabled collection always
  writes a version row on create, and the admin list and every `draft: true`
  query read from the versions table. A word with no version row would vanish
  from the admin. "No version rows" therefore means "no history": one create,
  no updates. The seed's create-then-update pattern would have written two.
- A text-level migration test does not catch a broken `down`; running it does.
  Payload's generator can order a `DROP CONSTRAINT` after the `CASCADE` that
  already removed it.
- A pinned hash protects only the file it was computed over: a cache of the
  unpacked database escaped the check until it was re-derived on every run
  (review round 1).
- Payload's default slugify drops umlauts (`Mädchen` → `mdchen`), so slugs for
  imported words are derived in prepare and stored with `generateSlug: false`.
- Payload's config sanitising mutates the collection objects it is given (adds
  timestamps); a test that imports `payload.config` sees changed `fields`.

## Known follow-ups

- The 379 Wörter words without an English term show an empty meaning state;
  the meanings issue gives them German definitions.
- Fixture words have no topics, Bangla, examples or related words yet, so the
  topic filter and Bangla specs exercise the empty and fallback states.
- #18: fingerprints, update rules and version rows for updates; "untouched" is
  currently any word whose import key exists.
- #30: relink the seed scenarios and grammar topics to imported words.
- The home page's starter words are still sorted by CEFR level and headword.
- README's command list does not mention the import commands (not in this
  issue's files); `docs/architecture.md` does.
