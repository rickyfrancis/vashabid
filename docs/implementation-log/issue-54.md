# Issue 54 Implementation Log: recording credits

## What was achieved

- **Every recording is credited where it plays.** Next to the player of an
  example (of a word or of a grammar topic), a news sentence and a reading
  sentence, small text names who speaks it and its license: "Voice: gretelen ·
  License: CC BY-NC 4.0". The speaker links to their page, the license to its
  Creative Commons deed, both in a new tab.
- **A word's pronunciation recording links to its Wikimedia Commons file
  page**, which holds its author and license: "Author and license: Wikimedia
  Commons".
- English and Bangla UI. Visible text and plain links, not a tooltip: reached
  with the Tab key, by touch and by a screen reader ("gretelen (opens in a new
  tab)").
- **The Wörter import brings the credits** of all 5,825 sentence recordings:
  speaker, license and attribution link, editable in the admin beside the
  recording link. Where Wörter has no attribution link (gretelen, Yeti,
  moskytoo, peschiber), it is the speaker's Tatoeba profile.
- **ADR 0006**: recordings are credited; the CC BY-NC ones stay while Vashabid
  is non-commercial and must be removed or cleared before any commercial use.

## How it was implemented

- **Prepare** (`src/lib/worter-import/recording-credit.ts`): `readRecordingCredit`
  reads `audio_by`, `audio_license` and `audio_attribution_url` for the three
  readers (examples, grammar examples, reading pool). A row without a recording
  has no credit. An attribution link that is not https counts as missing (none
  in Wörter).
- **Load**: `recordingSpeaker`, `recordingLicense`, `recordingAttributionUrl`
  beside `recordingUrl`, written by `recordingCreditData` and fingerprinted by
  `recordingCreditValues`, each only where it holds something (as #24 and #28
  do), so a sentence without a recording keeps its fingerprint. Content imported
  before follows #61's rule: an unedited recording is updated, an edited one is
  an import conflict.
- **Collections**: one shared row of fields
  (`collections/examples/recording-credit-fields.ts`) on `examples` and
  `reading-pool`; the attribution link takes https only (#28's check).
- **Pages** (`src/features/recordings/`): `sentenceRecordingSelect` for the
  repositories, `toSentenceRecording` for the view models (`recordingUrl` with
  its `recordingCredit`) and the `RecordingCredit` component next to the player.
  A later feature that plays a sentence recording (#87) uses the three together.
- **Commons page**: `commonsFilePage` works it out from the recording link, in
  the word page's view model; nothing is stored. It decodes the file name and
  encodes it once, and takes the original file's link and a transcoded copy's;
  any other shape has no page.
- **Migration** `20261215_083211_issue_54_recording_credits`: three nullable
  text columns on `examples`, `reading_pool` and their version tables.

## Decisions

- **Fingerprint only where there is a value.** Fingerprinting an empty credit
  as null also worked for re-imports, but broke #31's rollback, which takes the
  fingerprint of today's imported values.
- **License links are the canonical deed URLs** (`…/licenses/by/4.0/`), which
  Creative Commons shows in the reader's language.
- **"Voice" / "কণ্ঠ"** rather than "Recording by": short, and the order of the
  words works in both languages.
- **The Tatoeba profile is filled at prepare**, so what the admin and the API
  show is what the page links to.

## Tests added or updated

- `prepare-examples.test.ts`, `prepare-grammar-examples.test.ts`,
  `prepare-reading-pool.test.ts`: the credit of each table; the Tatoeba profile,
  URL-encoded; no recording, no credit; a link that is not https refused. The
  tests that said the credits stay out are replaced.
- `load-recording-credits.test.ts` (6): stored and fingerprinted; a repeat
  changes nothing; over content imported before, unedited recordings updated
  with one version row, the others untouched, an edited one a conflict; an
  editor's credit kept; a bundle prepared before.
- `recording-credit-fields.test.ts` (4): the fields and the https check on both
  collections.
- `pronunciation-view-model.test.ts` (+16): the Commons page of both link
  shapes, umlauts encoded or not, brackets, and nine shapes that have none.
- `examples-view-model.test.ts`, `view-model.test.ts` (grammar),
  `service.test.ts` (reading) and the three repository tests: the credit reaches
  the pages; an unknown license and a `javascript:` link have no link.
- `recording-credit.test.tsx` (6) and the page tests of words, grammar topics
  and reading.
- E2E: `word-examples.spec.ts` (credit links; Tab from speaker to license in the
  Bangla UI), `grammar-examples.spec.ts`, `reading.spec.ts`,
  `outside-links.spec.ts` (hören's Commons page).

## Verification

- **Full data** (the snapshot `local:589528229615`, `DATABASE_PUSH=false`,
  `NODE_OPTIONS=--max-old-space-size=4096`): main's import into a migrated,
  empty database, then this migration, then this branch's import twice.

  | Run | Updated | Conflicts | Edited | Wall time | Peak RSS |
  | --- | --- | --- | --- | --- | --- |
  | main (9dd1b5d), first import | 0 (all created) | 0 | 0 | 58 min 9 s | 2.47 GB |
  | this branch | **5,825** (3,261 examples, 2,564 reading sentences) | 0 | 0 | 5 min 1 s | 2.47 GB |
  | this branch again | **0** | 0 | 0 | 2 min 38 s | 2.81 GB |

  After it all 5,825 recordings have a speaker, a license and an attribution
  link. The first run wrote one version row per updated document and none for
  the others; the second wrote none. The unit tests ran beside part of main's
  import, so its time is high.
- **Commons pages**: all 14,956 word recordings of the snapshot have the
  expected shape, and the MD5 of every decoded file name starts with the
  folder Commons keeps it in, so the names are decoded right.
- **Seed fixture** regenerated: the diff holds only the three new fields (417 of
  1,700 examples and 4 of 200 reading sentences have a credit). The manifest
  keeps main's version label, as #26, #28 and #34 did.
- **Migration**: applied over main's imported database, down and up again.
- **CI on a fresh, migrated database**: `pnpm lint` 0 errors, unit tests 314
  files / 2,768 tests passed (the real-Postgres ones included, four workers,
  `--testTimeout=30000`, see below), `pnpm build` and `pnpm seed` passed, e2e
  against the production build with one worker: 262 passed.
- **After #102** (Next.js 16.5.1, Payload 3.96.0) all of it again on a fresh
  database, with the same counts. The full-data import was not repeated. The
  first e2e run had one failure, the mouse drag in `exercise-player.spec.ts`:
  the test presses the mouse while the page still scrolls, and the browser then
  starts no drag (16 of 100 traced drags). The second run passed, 262 of 262.
  The test now waits until the page is at rest: 0 of 100 drags failed, against 8
  of 100 without the wait, run alternately.
- **`AGENTS.md`**: `next dev` of 16.5.1 added 18 lines to it; with `agentRules`
  and `experimental.agentUpgrade` off in `next.config.ts` it leaves it alone.
- **Slow prepare tests on a disk `TMPDIR`**: the tiny Wörter databases of the
  prepare tests are written with one sync per table (30 tables: 1.3 s on this
  machine's disk, 3 ms in memory), so tests that prepare several times can pass
  Vitest's 5 s limit on a busy machine. Only the limit was raised for the run.

## What can be learned

- A test that pins "this never reaches the bundle" documents a decision; when
  the decision changes, that test is the place to start.
- A field added to an imported collection can break an old migration's `down`
  that reads today's imported values. Leaving empty values out of the
  fingerprint avoids it.

## Known follow-ups

- **Rolling back past this migration after an import**: the fingerprints then
  cover credits the older code does not know, so it counts those 5,825 documents
  as edited (the same holds for #24's and #28's fields). Restore the pre-import
  backup instead, as the runbook says.
- #97: credits of Wörter's texts, which extend ADR 0006.
- #87 (shadowing) plays recordings too and reuses `src/features/recordings/`.
- Before any commercial use: remove or clear the CC BY-NC recordings (filter by
  `recordingLicense`).
- `createWorterDatabase` (test support) could create its tables in one
  transaction, which ends the slow prepare tests above.
