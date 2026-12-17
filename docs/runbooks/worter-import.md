# Runbook: the Wörter import on staging and production

How to bring Wörter's content into a Vashabid database that people use: the first full import, a repeat import
after a Wörter or Vashabid change, and what to do when one fails. The import itself is described in
[`docs/architecture.md`](../architecture.md#wörter-import); the terms (import run, import conflict, seed fixture,
edited document) are in [`GLOSSARY.md`](../../GLOSSARY.md).

The import is **idempotent**: running it again with the same Wörter version changes nothing, and running it again
after a failure finishes the job. It never deletes imported content (content Wörter drops is archived) and never
overwrites an edited document (that becomes an import conflict).

## At a glance

| Step | Command | Expected time (measured, see [Durations](#durations)) |
| --- | --- | --- |
| 0. Prerequisites | Wörter file, SHA-256, disk, memory | – |
| 1. Backup | `pg_dump -Fc` | about 10 s (105 MB for a fully imported database) |
| 2. Migrate | `DATABASE_PUSH=false pnpm migrate` | seconds |
| 3. Seed (only where you seed at all) | `pnpm seed`, see [Seed before or after](#3-seed-before-or-after-the-import) | about 1 min (1.5 min over a full import) |
| 4. Import | `NODE_OPTIONS=--max-old-space-size=4096 pnpm import:worter` | 33–40 min first, about 2.5 min repeat |
| 5. Verify | the import run in the admin | minutes |
| 6. Repeat import | `pnpm import:worter` again: every document untouched | about 2.5 min |

## 0. Prerequisites

- **The deployed commit.** The import is the code of the commit the app runs: run it from that container or
  checkout, after that commit's migrations.
- **The Wörter file.** By default the import downloads the pinned release (`src/lib/worter-import/release.ts`:
  tag and the SHA-256 of `worter.db.gz`) from the private `rickyfrancis/worter` repository, which needs a
  `GITHUB_TOKEN` that can read it, and checks the hash; a mismatch stops the import. On a server without that
  token, copy the release's `worter.db.gz` over, check it and unpack it, and point `WORTER_DB_PATH` at it:

  ```bash
  sha256sum worter.db.gz   # must equal pinnedWorterRelease.sha256 in src/lib/worter-import/release.ts
  gunzip -k worter.db.gz   # worter.db, about 170 MB
  export WORTER_DB_PATH=$PWD/worter.db
  ```

  With `WORTER_DB_PATH` the import does not check the hash itself (it records `local:<hash prefix>` as the Wörter
  version on the run), so the check above is the one that counts. Keep the file read-only (`chmod a-w`).
- **Memory.** The load needs a 4 GB Node heap: `NODE_OPTIONS=--max-old-space-size=4096`. With the default heap the
  full import runs out of memory. Measured peak resident memory: 2.2–2.9 GB for a first import, 2.9–3.0 GB for a
  repeat (it reads an index of every stored document to compare). Give the container or host at least 4 GB free
  besides Postgres.
- **Disk.** The prepared bundle (`.worter-import/bundle`, git-ignored) takes 410 MB; the database grows by
  about 1.1 GB on the first import (from 12 MB seeded to 1.09 GB, `pg_database_size`), and every later import that
  updates documents adds version rows (the live database is 2 GB after a dozen content imports); a `pg_dump -Fc`
  backup of the imported database is about 105 MB. Have 3 GB free before you start.
- **`DATABASE_PUSH=false`.** Always, on any shared database: schema push would alter or drop columns. Migrations
  only (see README, "Database strategy").
- **Time.** A first import takes 33–40 minutes on our machine; the app keeps serving while it runs (pages show
  the content as it arrives). Pick a quiet window; editors should not edit imported content meanwhile (their
  edits are safe, see [What a failure leaves behind](#what-a-failure-midway-leaves-behind), but may become import
  conflicts).

## 1. Backup first

Before every import, take a custom-format dump. It is the only way back from a bad Wörter version.

```bash
pg_dump -Fc --no-owner -d "$DATABASE_URL" -f vashabid-$(date +%Y%m%d-%H%M)-pre-import.dump
pg_restore --list vashabid-*-pre-import.dump | head   # the dump is readable
```

The dump holds the database only, not the uploaded image files. Take a copy of the `MEDIA_DIR` folder with it
(README, "Uploaded images"), so a restored database finds the images it names:

```bash
tar -czf vashabid-$(date +%Y%m%d-%H%M)-media.tar.gz --exclude=./voice-samples -C "$MEDIA_DIR" .
```

The learners' voice samples stay out: they are promised to be gone after 30 days. The import itself never touches images. After a restore, unpack the archive into `MEDIA_DIR` only if images were
deleted or replaced since the dump.

To restore (into the same database, replacing what the import wrote):

```bash
# Stop the app first: restoring under live traffic mixes old and new rows.
pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" vashabid-YYYYMMDD-HHMM-pre-import.dump
```

`--clean --if-exists` drops each object before recreating it, so the restore also works on a database the import
changed. Tested on a scratch database: a dump of the seeded database (2.9 MB, 0.5 s), then a full import, a dump of
that (105 MB, 11 s), then `pg_restore --clean --if-exists` of the first dump over the imported database: 19 s, exit
status 0, no errors, and the database was back to its seeded state (111 words, 1,700 examples, one import run).

## 2. Migrate

```bash
DATABASE_PUSH=false pnpm migrate
```

On Coolify, `pnpm start:production` already migrates when the container starts; run it by hand only on a checkout.

## 3. Seed before or after the import

The seed (`pnpm seed`) is development and CI content: users (a development admin, refused in production with the
default password, and a learner fixture, skipped in production), five hand-made topic tags, eight scenarios and the
seed fixture (batch 1 of Wörter). **Staging and production do not need it** (README, "Testing"): migrate, then
import into the empty database. That is the cleanest order we measured: every document created, no import conflict.

If you do seed a database that gets the full import (we do on the live tailnet server, to have the scenarios and
the test accounts), both orders work and stay stable afterwards; they differ in one topic tag:

| | Seed, then import | Import, then seed |
| --- | --- | --- |
| First import | 33 min; it updates about 1,400 rows the seed fixture wrote (their links to words outside the fixture) once | 40 min (a busier machine; the same work within noise) |
| The topic tag *food* | The import adopts the seed's hand-made *Essen und Trinken*, which counts as edited: **one import conflict on every full import** (resolve it in the admin, #19) | Two tags: Wörter's *Essen & Trinken* and the seed's *Essen und Trinken*. No conflict; delete or merge the seed's by hand |
| Later seeds and imports | Untouched both ways (the seed leaves imported content alone since #42) | Same |

So: on staging and production, seed **after** the import if at all; on a development or demo database that is
reseeded on every deploy, keep seeding first and expect the one conflict.

## 4. Import

### Staging and production (Coolify app container)

The import is a one-off command in the running app container, which reaches Postgres over the private network
(README, "Deployment"). Nothing needs to be exposed.

```bash
# On the VPS: find the app container
docker ps --filter "label=coolify.name" --format '{{.Names}}\t{{.Image}}'
docker exec -it <app-container> sh
# Inside the container (DATABASE_URL, PAYLOAD_SECRET and DATABASE_PUSH=false come from the deploy secrets)
echo "$DATABASE_PUSH"                     # must print false
pnpm exec tsx --version                   # the import runs on tsx (a devDependency)
NODE_OPTIONS=--max-old-space-size=4096 WORTER_DB_PATH=/path/to/worter.db pnpm import:worter 2>&1 | tee import.log
```

- Copy the Wörter file in with `docker cp worter.db <app-container>:/tmp/worter.db` (or leave `WORTER_DB_PATH` out
  and give the container a `GITHUB_TOKEN`).
- Run it under `tmux` or `nohup` on the VPS: it takes 33–40 minutes the first time, and a dropped SSH session must not
  kill it (if it does, see [re-run](#re-running-after-a-failure)).
- If the image has no `tsx` (an image built without devDependencies), run the same command from a checkout of the
  deployed commit on the VPS host instead (`pnpm install --frozen-lockfile`, the deploy secrets in the environment,
  `DATABASE_URL` pointing at the private Postgres address).
- Staging first, then production, with the same Wörter version: the counts and durations of the staging run tell
  you what production will do.
- To prepare once and load the same bundle everywhere: `pnpm import:worter:prepare --out <dir>`, copy `<dir>`, then
  `pnpm import:worter:load <dir>` (the run then shows no prepare time).

### How we run it here (the live tailnet server)

`.claude/coord/live/deploy.sh` keeps Vashabid live on the tailnet. It deploys in place, into two slots with a
`current` symlink: checkout → install → `pnpm migrate` (push off) → build → `pnpm seed` → with `IMPORT=1`
`pnpm import:worter` with the 4 GB heap → switch the symlink → restart → health check. The backup is taken by hand
first:

```bash
docker exec vashabid-coord-pg pg_dump -Fc -U payload vashabid_live3 > .claude/coord/live/backups/vashabid_live3-$(date +%Y%m%d-%H%M)-pre-<sha>.dump
IMPORT=1 .claude/coord/live/deploy.sh          # deploy origin/main with a full import
.claude/coord/live/import.sh                   # or: import into the live slot without a deploy
```

A failure before the switch leaves the old slot serving; the import's writes so far stay in the database (see
below), and the next `IMPORT=1` deploy finishes them.

## 5. Verify

Open **Admin → Wörter import → Import runs** and the newest run (also printed at the end of the command):

- **Status** *Succeeded*. *Failed* names the collection and the error; see [re-run](#re-running-after-a-failure).
- **Wörter version** and **Source SHA-256**: the version you meant to import (`local:<prefix>` for a local file).
- **Subset** unticked (ticked only for the seed fixture).
- **Prepare (ms)**, **Bundle files (ms)**, **Load (ms)**: how long each phase took.
- **Counts per collection**: one row per collection and global. **Loaded must equal In bundle** on every row (the
  import checks it and stops otherwise), and the counts should look like the table under [Durations](#durations):
  a first import creates everything, a repeat leaves everything untouched. Each row's **Duration (ms)** is how long
  that collection took.
- **Import conflicts**: edited documents Wörter changed, left as they are. Work through them under **Import
  conflicts** (take Wörter's version or keep yours). Expected: none on a database that was not seeded first; on one
  that was, one on every full import, the topic tag *Essen und Trinken*, which the seed creates by hand and the
  import adopts.
- **Archived documents**: documents this Wörter version no longer has. None on a first import; on an update, check
  that the number is plausible before you go on (a broken bundle archives too much: restore the backup).
- **Warnings**: what did not come in cleanly. Expected: 12 grammar explanations whose Markdown emphasis never
  closes (fix by hand in the topic), and on a database with the old seed content, scenario links that found no
  match.

Then spot-check the site: a word page (`/en/words/der-mann`), a batch, the grammar path, search by a form.

## 6. Repeat import: expect no changes

```bash
NODE_OPTIONS=--max-old-space-size=4096 pnpm import:worter
```

Every row's **Created**, **Updated** and **Archived** must be 0 and **Untouched** equal to **In bundle**, with the
same conflicts as before (the topic tag one if you seeded first). Anything else means something writes imported fields outside the import: find it before you
rely on re-imports.

## Durations

Measured on 2026-12-11 on our development machine (12 cores, 30 GB, Postgres 16 in Docker on the same host, NVMe),
the pinned snapshot `db-2026-11-28-examples-cefr`, `DATABASE_PUSH=false` on freshly migrated databases, with
`/usr/bin/time -v` around each command. Other work shared the machine (load average 6–11), so expect ±25 %. A VPS
with fewer cores and a network hop to Postgres will be slower: time the staging run and plan production from it.

| | First import over the seed | First import, empty database | Repeat import |
| --- | --- | --- | --- |
| Wall time (`pnpm import:worter`) | 33 min 0 s | 40 min 15 s | 2 min 9 s – 2 min 53 s |
| Prepare (run's *Prepare*) | 8.7 s | 7.1 s | 6–8 s |
| Bundle files (writing, 410 MB) | 2.5 s | 2.7 s | 3 s |
| Load (run's *Load*) | 32 min 44 s | 40 min 3 s | 1 min 57 s – 2 min 41 s |
| Peak resident memory | 2.2 GB | 2.9 GB | 2.9–3.0 GB |

Per collection (each counts row's *Duration*):

| Collection | In bundle | First, over the seed | First, empty | Repeat |
| --- | ---: | ---: | ---: | ---: |
| words (with the search index and retired words) | 15,033 | 13 min 22 s | 17 min 13 s | 1 min 23 s – 1 min 39 s |
| examples | 133,417 | 15 min 26 s | 16 min 57 s | 27–37 s |
| phrases | 14,979 | 2 min 45 s | 3 min 29 s | 4–5 s |
| reading-pool | 15,100 | 59 s | 1 min 56 s | 2 s |
| grammar-exercises | 1,642 | 5 s | 14 s | < 1 s |
| grammar-mistakes | 1,262 | 5 s | 9 s | < 1 s |
| grammar-topics | 84 | 1.5 s | 2.5 s | < 1 s |
| batches, gender-rules, topic-tags, learner-errors, false-friends, graded-input-links, sources, cefr-milestones, outside-links | 151, 30, 27, 11, 88, 23, 28, 1, 1 | < 1 s each | < 1 s each | < 1 s each |

What a correct run shows (counts):

- **First import into an empty database**: every row *Created* = *In bundle*, nothing else, no conflict.
- **First import over the seed**: the seed fixture's documents are *Untouched* (words, grammar) or *Updated* once
  (about 1,195 examples, 112 reading sentences, 71 false friends, 8 learner errors, 1 phrase: their links to words
  outside the fixture), the rest *Created*; one conflict (the topic tag *food*).
- **Repeat import**: every row *Untouched* = *In bundle*, nothing created, updated or archived; the one conflict
  again if you seeded first.
- **Seed over a full import**: 1–1.5 min, every imported document untouched (peak 1.6 GB with Node's default heap).

The first import is a one-off of about 40 minutes, the app serving throughout; repeats take a few minutes. That is
well inside a deploy window, so the Local API path stays (ADR 0003: direct writes for the bulk examples only if the
import is too slow; it is not).

## What a failure midway leaves behind

A load writes collection by collection, one document at a time, through the Local API. If it stops (an error, the
process killed, the database gone):

- every document written so far **stays**, published; the collections after the failure are as they were;
- a run that fails with an error is recorded as **Failed** with the collection and the error; a killed process
  records no run at all;
- no document is half-written: each is written in its own transaction (the re-run below found none).

### Re-running after a failure

Fix the cause (memory: the 4 GB heap; the database: its connection) and run the same command again. The import
compares each document with Wörter by its import key and fingerprint: documents already written are untouched,
the rest are created or updated. Shown on a scratch database: a first import over the seed, killed (`SIGTERM`)
25 minutes in, four minutes into the examples, had stored all 15,033 words and 23,245 of the 133,417 examples and
recorded no import run. The same `pnpm import:worter` again succeeded in 29 min 35 s: the words and everything
loaded before the examples untouched; examples 22,955 untouched, 110,172 created and 290 updated (seed fixture rows
the killed run had not reached); reading sentences and phrases as in a first import; every **Loaded** equal to
**In bundle**.

If you would rather not keep a partial import (say the failure was a wrong Wörter version), restore the backup
instead.

## When to restore the backup

- The run archived far more than expected, or created documents twice (it should never: the count check would
  stop it).
- The wrong Wörter version was imported and editors have not touched the content since.

Restoring also throws away anything editors did after the backup, so check the admin's recent changes first.
