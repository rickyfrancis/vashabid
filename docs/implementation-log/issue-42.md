# Issue 42 Implementation Log: full import, measured, with a runbook

## What was achieved

- **The whole of Wörter in Vashabid, end to end, measured.** A full first import of the pinned snapshot
  (`db-2026-11-28-examples-cefr`, `local:589528229615`) over a freshly migrated and seeded database completed with
  every collection's **Loaded equal to In bundle**: 30 gender rules, 27 topic tags, 15,033 words, 151 batches,
  84 grammar topics, 1,642 grammar exercises, 1,262 grammar mistakes, 11 learner errors, 88 false friends,
  133,417 examples, 15,100 reading sentences, 23 graded-input links, 14,979 phrases and the two globals. A repeat
  import left every document untouched.
- **The import run shows how long everything took** (spec #15, story 21; ADR 0003): each counts row has its
  collection's **Duration (ms)**, and the run has **Prepare (ms)** (preparing the bundle from the Wörter database),
  **Bundle files (ms)** (writing the bundle, or reading it for a load of a prepared bundle) and **Load (ms)**
  (renamed from "Duration (ms)": the same field, `durationMs`). All read-only in the admin like the rest of the run;
  the console summary prints them too.
- **The seed no longer rewrites imported content on every deploy.** A seed over a fully imported database leaves
  every imported document untouched (before: ~1,195 examples, 112 reading sentences, 1 phrase, 71 false friends and
  8 learner errors per seed, which the next import then wrote back, a version row each time).
- **A runbook** for staging and production: [`docs/runbooks/worter-import.md`](../runbooks/worter-import.md),
  linked from the README and `docs/architecture.md`.

## How it was implemented

- **Durations measured in the commands' own path.** `import-worter.ts` holds what the CLI runs:
  `importWorter` (resolve → prepare → write the bundle → load, for `pnpm import:worter`) and
  `loadPreparedBundle` (read the bundle → load, for `pnpm import:worter:load` and now the seed). Each times its
  phases with an injectable clock (`performance.now` by default) and passes them to `loadBundle` as `phases`;
  `loadBundle` times each collection and global (loader and count check; for words the search index and retired
  words too) with the same clock and stores `durationMs` on its counts row. `cli.ts` only resolves the source and
  prints the run.
- **The flip-flop, two causes**, found by diffing the fixture's rows against the full bundle's and by counting the
  seed's updates on a fully imported database:
  1. A subset load resolved its links (examples' and reading sentences' token links, phrases' words, false friends'
     and mistakes' words, grammar labels) against the documents **it** loaded, so every link to a word outside the
     fixture became none. A subset load now resolves them against every stored imported document (the count
     check's read, which the load already did), so over a full import it writes the links the full import wrote.
     On a database with only the seed nothing changes.
  2. Prepare kept only the subset's grammar topics in an example's labels (`readExampleGrammar`), so 293 examples
     lost labels like *demonstrative-pronouns*. Prepare now keeps every Wörter topic in a subset too (token links
     already worked that way), and a subset load leaves out the topics the database does not hold
     (`withStoredGrammarTopics`); a full load still stops on a topic it has not stored. The regenerated fixture's
     rows are now identical to the full bundle's, collection by collection (1,700 examples, 200 reading sentences,
     865 phrases, …).
- **Migration** `20261211_192931_issue_42_import_durations`: three nullable numeric columns
  (`import_runs.prepare_duration_ms`, `import_runs.bundle_duration_ms`, `import_runs_counts.duration_ms`). Nullable
  because runs recorded before have none and a load of a prepared bundle has no prepare. The generated `down` drops
  the three columns and needed no patch.

## Measurements

All with `/usr/bin/time -v`, `DATABASE_PUSH=false` on freshly migrated databases (`vashabid_t42`, scratch
`vashabid_t42_b` and `vashabid_t42_k`), `NODE_OPTIONS=--max-old-space-size=4096`, one run at a time; other workers
shared the machine (load average 6–11). The runbook's [Durations](../runbooks/worter-import.md#durations) has the
per-collection table.

| Run | Wall time | Load | Peak RSS | Result |
| --- | --- | --- | --- | --- |
| A1 migrate | 9.6 s | | 0.4 GB | 33 migrations, this one included |
| A2 seed (empty) | 51 s | | 0.6 GB | |
| A3 full import over the seed | 33 min 0 s | 32 min 44 s | 2.2 GB | every Loaded = In bundle; 1 conflict (topic tag *food*) |
| A4 repeat import | 2 min 9 s | 1 min 57 s | 3.0 GB | all untouched |
| A5 seed over the full import, before the label fix | 1 min 22 s | | 1.9 GB | 293 examples updated |
| A6 import after it | 2 min 53 s | 2 min 41 s | 2.9 GB | the same 293 updated back |
| A7–A10 seed, import, seed, seed (after the fix) | 1 min 16 s, 2 min 37 s, 1 min 23 s, 1 min 27 s | | 2.5–2.9 GB | everything untouched, 1 conflict |
| B2 full import, empty database | 40 min 15 s | 40 min 3 s | 2.9 GB | all created, no conflict |
| B3 seed after it | 1 min 20 s | | 2.6 GB | imported content untouched; seed's 5 tags created (a second *food* tag) |
| B4 repeat import | 2 min 24 s | 2 min 12 s | 3.0 GB | all untouched, no conflict |
| B6 seed, Node's default heap (2.2 GB) | 1 min 24 s | | 1.6 GB | untouched |

The brief's earlier figures (40–58 min, 2.2–3.0 GB) hold; the first import is a one-off of about 40 minutes, so
ADR 0003's fallback (direct writes for the bulk examples) is not needed and was not built.

## Decisions

- **Durations as numbers in milliseconds**, like the existing `durationMs`; the existing field is relabelled
  **Load (ms)** (no column change) so it reads apart from **Prepare (ms)** and **Bundle files (ms)**. The new
  fields are nullable: older runs have none, a load of a prepared bundle has no prepare.
- **A collection's duration includes its count check** and, for words, the search index refresh and the retired
  words, because that is the time the collection costs a run.
- **The bundle phase** is writing the bundle for `import:worter` and reading it for `import:worter:load` and the
  seed: the only file work each command does.
- **Subset references resolve against every stored document** only for subset bundles; a full load keeps its own
  map, so a full bundle that names a document it does not hold still stops (examples' grammar topics) as before.
- **The flip-flop fix stays in the import's own rules** (prepare keeps the full rows; load resolves against what
  is stored) rather than making the seed skip content a full import wrote: the seed still updates a database that
  only ever had the seed.
- **Seed order in the runbook**: staging and production import into the migrated, empty database and seed after
  if at all; the live tailnet server keeps seeding first, with its one known topic tag conflict (#19's actions,
  the adoption itself left alone as briefed).
- **No direct writes** (ADR 0003 fallback): the measured first import is 33–40 min.

## Tests added or updated

- `load.test.ts`: each counts row records its collection's or global's duration (a clock that moves only while
  the fake database writes: 100 ms per word created, 40 ms per global).
- `import-worter.test.ts` (new): the import from a tiny Wörter database records prepare and bundle-file durations;
  a load of a prepared bundle records reading the bundle and no prepare.
- `import-runs-collection.test.ts`: the new fields, labels and the counts row's duration.
- `cli-args.test.ts`: the summary prints "Before the load: prepare …, bundle files …" and each collection's time.
- `load-token-links.test.ts`: a subset over a full import links the words the database holds; the example is
  untouched.
- `prepare-grammar-examples.test.ts`: a subset keeps every grammar label (was: only its own topics').
- `load-grammar-examples.test.ts`: a subset leaves out a topic the database does not hold; over a full import it
  keeps the full import's labels, untouched.
- `seedFixtureWords.test.ts`: the seed's run records reading the fixture and each collection's duration; the
  "over a full import" test now builds the grammar topics the fixture's examples name and checks the examples are
  untouched too.
- E2E `import-runs.spec.ts` (new): an admin sees the seed run's load, bundle-file and per-collection durations on
  the run's admin page.

## Verification

- **Full import and repeat** (`vashabid_t42`, migrate with push off → seed → `pnpm import:worter` twice): see
  Measurements; every counts row's Loaded equal to In bundle, the repeat all untouched.
- **Seed/import flip-flop gone on Postgres**: after the fixes, seed → import → seed → seed over the full import:
  every imported document untouched in each, the import created, updated and archived nothing.
- **Idempotent after a kill** (`vashabid_t42_k`): a first import killed 25 min in (15,033 words and 23,245 examples
  stored, no run recorded) re-ran to success in 29 min 35 s, Loaded = In bundle everywhere.
- **Backup and restore**: `pg_dump -Fc` of the seeded database (2.9 MB, 0.5 s) and of the fully imported one
  (105 MB, 11 s); `pg_restore --clean --if-exists` of the first over the second in 19 s, exit 0, back to the seeded
  counts.
- **Migration**: main's 31 migrations as batch 1, this one as batch 2; seed records the durations (15 of 15 count
  rows); `migrate:down` drops the three columns; up again and seed.
- **Checks on a fresh `vashabid_t42`**: `pnpm lint` clean, `pnpm test:unit` 285 files / 2,543 tests passed,
  `pnpm build` passed, `pnpm seed` passed; e2e against the production build (`pnpm start` on 3101, one worker):
  251 passed (5.2 min), the new `import-runs.spec.ts` included.

## What can be learned

- A subset that is meant to sit on top of the full content has to produce exactly the full content's rows, and its
  load has to resolve references against what is stored, not against what it brought. Diffing the subset's bundle
  against the full bundle row by row found the second cause in a minute; the counts of a seed over a full import
  found that there was one.
- Timing belongs in the command's own code path: the CLI was untestable top-level code, so the phases moved into
  `import-worter.ts`, which a test drives with a tiny Wörter database and the fake Payload.
- On a shared machine the durations vary by tens of percent with the other workers' load; the runbook gives ranges
  and the load average at the time, not a single figure.

## Known follow-ups

- **The topic tag *food*** (not touched, as briefed): seeding before a full import gives one import conflict on
  every full import (the import adopts the seed's edited *Essen und Trinken*); seeding after gives a second tag
  beside Wörter's *Essen & Trinken*. #19's conflict actions resolve the first; the seed's tag itself could go.
- **The container steps of the runbook are untested on a real Coolify container** (there is no staging yet):
  whether the Nixpacks image keeps `tsx` (a devDependency) decides between the one-off command in the app container
  and the checkout fallback the runbook describes.
- **Version rows accumulate**: every content import that updates documents adds a version row per document (the
  live database is 2 GB against 1.1 GB for a fresh full import). A `maxPerDoc` on the imported collections'
  versions would bound it.
- **A repeat import peaks higher than a first one** (3.0 GB against 2.2–2.9 GB): it reads an index of every stored
  document. Keep the 4 GB heap for repeats too.
- **Rolling back across many migrations at once fails in #31's `down`** (it reads examples through Payload with
  the current config, which names columns later migrations' `down` already removed). One migration at a time
  works; this issue's `down` is fine on its own.
- The pinned release's download (no `WORTER_DB_PATH`) was not timed: all runs here used the local snapshot.
