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
| 1. Backup | `pg_dump -Fc` | DUMP_TIME |
| 2. Migrate | `DATABASE_PUSH=false pnpm migrate` | seconds |
| 3. Seed | `pnpm seed` (see [Seed before or after](#seed-before-or-after-the-import)) | SEED_TIME |
| 4. Import | `NODE_OPTIONS=--max-old-space-size=4096 pnpm import:worter` | FULL_TIME first, REPEAT_TIME repeat |
| 5. Verify | the import run in the admin | minutes |
| 6. Repeat import | `pnpm import:worter` again: every document untouched | REPEAT_TIME |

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
  full import runs out of memory. Measured peak resident memory: PEAK_RSS for a first import, REPEAT_RSS for a
  repeat. Give the container or host at least 4 GB free besides Postgres.
- **Disk.** The prepared bundle (`.worter-import/bundle`, git-ignored) takes BUNDLE_SIZE; the database grows by
  DB_GROWTH on the first import (DB_SIZE in all, measured with `pg_database_size`); a `pg_dump -Fc` backup of the
  imported database is DUMP_SIZE. Have twice that free before you start.
- **`DATABASE_PUSH=false`.** Always, on any shared database: schema push would alter or drop columns. Migrations
  only (see README, "Database strategy").
- **Time.** A first import takes about FULL_TIME on our machine; the app keeps serving while it runs (pages show
  the content as it arrives). Pick a quiet window; editors should not edit imported content meanwhile (their
  edits are safe, see [What a failure leaves behind](#what-a-failure-midway-leaves-behind), but may become import
  conflicts).

## 1. Backup first

Before every import, take a custom-format dump. It is the only way back from a bad Wörter version.

```bash
pg_dump -Fc --no-owner -d "$DATABASE_URL" -f vashabid-$(date +%Y%m%d-%H%M)-pre-import.dump
pg_restore --list vashabid-*-pre-import.dump | head   # the dump is readable
```

To restore (into the same database, replacing what the import wrote):

```bash
# Stop the app first: restoring under live traffic mixes old and new rows.
pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" vashabid-YYYYMMDD-HHMM-pre-import.dump
```

`--clean --if-exists` drops each object before recreating it, so the restore also works on a database the import
changed. Tested on a scratch database (RESTORE_TEST).

## 2. Migrate

```bash
DATABASE_PUSH=false pnpm migrate
```

On Coolify, `pnpm start:production` already migrates when the container starts; run it by hand only on a checkout.

## 3. Seed before or after the import

SEED_ORDER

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
- Run it under `tmux` or `nohup` on the VPS: it takes FULL_TIME the first time, and a dropped SSH session must not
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
  conflicts** (take Wörter's version or keep yours). Expected on every full import: one, the topic tag *Essen und
  Trinken*, which the seed creates by hand and the import adopts.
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
same one conflict. Anything else means something writes imported fields outside the import: find it before you
rely on re-imports.

## Durations

DURATIONS

## What a failure midway leaves behind

A load writes collection by collection, one document at a time, through the Local API. If it stops (an error, the
process killed, the database gone):

- every document written so far **stays**, published; the collections after the failure are as they were;
- a run that fails with an error is recorded as **Failed** with the collection and the error; a killed process
  records no run at all;
- nothing is half-written: each document's write is one transaction.

### Re-running after a failure

Fix the cause (memory: the 4 GB heap; the database: its connection) and run the same command again. The import
compares each document with Wörter by its import key and fingerprint: documents already written are untouched,
the rest are created or updated. Shown on a scratch database: KILL_TEST.

If you would rather not keep a partial import (say the failure was a wrong Wörter version), restore the backup
instead.

## When to restore the backup

- The run archived far more than expected, or created documents twice (it should never: the count check would
  stop it).
- The wrong Wörter version was imported and editors have not touched the content since.

Restoring also throws away anything editors did after the backup, so check the admin's recent changes first.
