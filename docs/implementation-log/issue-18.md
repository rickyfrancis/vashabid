# Issue 18 Implementation Log: re-import rules

## What was achieved

- **A Wörter import can run again at any time** (ADR 0001). The second run of the
  same bundle changes nothing: no write, no version row, every word untouched.
- **Edited documents are recognised by fingerprint.** Each imported word stores
  a SHA-256 of the values the import wrote (its imported fields only, never
  Bangla, explanations or the locked slug). A word whose imported fields no
  longer hash to it, or that has an unpublished draft, is an **edited
  document**.
- **The update rules, for every imported collection:**
  - new → created and published, one version row (as in #17);
  - unedited and changed → updated, with a version row and a fresh fingerprint;
    Vashabid-only content (Bangla) and the slug stay;
  - unedited and unchanged → untouched, no write;
  - edited and changed by Wörter → **import conflict**: the word is left as it
    is and flagged, the incoming values are kept on the conflict;
  - edited and unchanged → untouched, not a conflict;
  - missing from the new Wörter version → archived, edited or not, never
    deleted; an admin-archived word is left alone;
  - archived by an import and back in the bundle → restored to active, then the
    same rules.
- **Import conflicts** are a collection of their own (`import-conflicts`, admin
  group "Wörter import"), one per document: title, status (open, taken, kept,
  withdrawn), collection, import key, a link to the document, the incoming
  values (ready to apply as they are) and their fingerprint, and the Wörter
  version. A repeat import with the same incoming values doesn't duplicate an
  open conflict; newer incoming values replace those on it; a conflict that no
  longer applies is withdrawn.
- **The import run shows what it did:** counts per collection (in bundle,
  loaded, created, updated, archived, untouched, conflicts), every conflict with
  links to its document and to the conflict, and the archived documents with
  edited ones marked. The console summary prints the same.
- **Words carry the bookkeeping:** fingerprint, **edited**, **open import
  conflict** and **archived by the import**, read-only in the admin sidebar and
  hidden from the public API. The admin can filter the words list by edited and
  by open import conflict (both stored, indexed checkboxes kept current by the
  import and a save hook).
- **The import never publishes an editor's draft.** Every write on a word with
  an unpublished draft goes onto the draft.

## How it was implemented

- **One declaration per collection.** `ImportedCollection`
  (`src/lib/worter-import/imported-collection.ts`) holds what a collection
  declares: its create data, its update data (imported fields only), its
  `importedValues` (the imported fields read back from a stored document as
  plain values: no row ids, absent as `null`) and the title the run shows.
  Words declare it in `words.ts`. The rules (`update-rules.ts`,
  `loadImportedCollection`), the edited test (`isEdited`), the bookkeeping
  fields (`createImportBookkeepingFields`) and the save hook
  (`createEditedFlagHook`) are generic; a later content collection adds a
  declaration, the fields and the hook, and gets every rule.
- **Fingerprint** (`fingerprint.ts`): SHA-256 of a canonical serialisation
  (object keys sorted, absent as `null`, lists in order). Words have no jsonb
  imported field yet, but later collections (grammar explanations as rich text)
  do; the canonical form makes a value read back from Postgres hash the same as
  the one written.
- **The import reads the latest versions** (`find` with `draft: true`), so an
  editor's unpublished draft counts as the word's current state. Payload's
  update merges onto the latest version, draft or not, and publishes it: an
  update of a word with a pending draft would publish the editor's work. Such a
  word therefore counts as edited, and the import's bookkeeping writes (conflict
  flag, archiving, restoring) go onto the draft with `draft: true`.
- **"Changed" compares Wörter with Wörter**: the incoming fingerprint against
  the stored one. That makes "keep mine" (#19) work as the spec says: storing
  the incoming fingerprint on the word makes the same Wörter values untouched
  next time, while the word stays edited.
- **One decision, one write per word.** For each bundle row the loader decides
  the outcome, collects what to write (restore, update data, conflict flag,
  withdrawn flag) and makes at most one update, so a run writes nothing for an
  untouched word.
- **Conflicts per document, in their own collection** rather than a group on
  the word: a group would put the incoming values into every version row of
  the word (drafts write many), every later collection (#20–#34) would need the
  same fields, and resolved conflicts would be lost. The collection keeps a
  history of conflicts across collections; #19's actions read the open one by
  import key and write `taken` or `kept`. The word's `openImportConflict` flag
  gives the list filter and the mark on the word.
- **Words imported before fingerprints** (by #17's import): a word that still
  matches Wörter gets its fingerprint (a bookkeeping write, counted untouched);
  one that differs counts as edited, since nobody can tell whether an editor or
  Wörter changed it.
- **Count check**: after each collection the loader re-reads the stored import
  keys; a missing one stops the run before it is recorded; the run stores the
  loaded count next to the bundle count.
- **The fake Payload models versions and drafts** (opt-in per collection):
  every write appends a version row, `draft: true` updates only the version,
  updates merge onto the latest version, groups merge field by field, and
  `find` with `draft: true` reads the latest versions. The version-row and
  draft rules are tested against it.

## Tests added or updated

- `src/lib/worter-import/load.test.ts` (fake Payload with versions): fingerprint
  on create; a word as Postgres returns it (row ids, key order, empty groups) is
  untouched; unedited change updated with a version row, Bangla and slug kept;
  edited change → conflict (stored values, run list, flag); repeat import keeps
  one conflict and writes nothing; newer incoming values replace the stored
  ones; edited but unchanged → untouched; a pending draft is edited and stays a
  draft; archived not deleted, edited archived listed; archived stays without a
  write; admin-archived left alone (dropped or not); returning archived word
  restored, restored and updated, restored as a conflict; conflicts withdrawn
  (edit undone, Wörter went back, word dropped); a dropped word with a draft is
  archived on the draft; words imported before fingerprints; the loaded count.
- `fingerprint.test.ts`: key order, list order, nested values, absent as null.
- `words-collection.test.ts`: the bookkeeping fields (read-only, admin/editor
  read, filterable) and the edited flag hook (unchanged, changed and changed
  back, draft, a word written in Vashabid).
- `import-conflicts-collection.test.ts` (new), `import-runs-collection.test.ts`
  (loaded count, conflict list, archived list), `cli-args.test.ts` (summary
  with lists).
- E2E (`admin.spec.ts`): import conflicts closed to visitors and learners and
  not writable over REST; the bookkeeping is not in the public words API; an
  admin can filter words by edited and open import conflict.

## Verification

- **Real Postgres, seed fixture** (a script against the Local API, after
  `pnpm seed` on a fresh database): all 101 words read back hash to their
  stored fingerprint; a repeat load leaves 101 untouched with no new version
  row. An admin's Bangla edit leaves the word unedited; an admin's change of the
  English terms marks it edited; an editor's draft marks it edited on the draft;
  the `edited` filter finds both. A changed bundle (three words changed, one
  dropped) gives 1 updated (Bangla and slug kept, fresh fingerprint that
  round-trips), 2 conflicts (the draft stays a draft, the published version
  untouched, the flag on the draft), 1 archived, 4 version rows; the same
  bundle again writes nothing; the original bundle again restores the archived
  word, updates the changed one back and withdraws both conflicts.
- **Full snapshot** (`WORTER_DB_PATH` at the coordination snapshot, over the
  seed): `pnpm import:worter` created 14,932 words and left the 101 fixture
  words untouched in 4 min 38 s (load; 4 min 44 s wall time). The re-import
  (`pnpm import:worter:load`) left all 15,033 untouched in **8.1 s** (13 s wall
  time; #17's key-only check took 3.5 s; reading the latest versions and
  hashing costs the rest). Afterwards: 15,033 words, 15,033 version rows (one
  each), 0 fingerprint mismatches, 0 edited. The snapshot's SHA-256 was the same
  before and after.
- **Migration**: main's migrations as batch 1, this one as batch 2, then down,
  up and `pnpm seed` with push off. The generated `down` dropped the
  locked-documents foreign key after `DROP TABLE … CASCADE` had removed it (as
  in #17); it now drops it first, and a migration test checks the order.
- `pnpm run ci` on a fresh database: lint clean, 84 files / 1149 unit tests
  passed, build passed, seed passed; the local e2e step (on `next dev` with
  parallel workers) had 31 navigation timeouts in page specs this issue does not
  touch, 95 passed. The e2e suite the way GitHub CI runs it (production build,
  `pnpm start`, one worker, port 3101): 126 passed.

## Review round 1

- **Edits during a run.** The loader read all documents once and wrote from
  that snapshot, so an edit or draft an editor saved during a run could be
  overwritten or published. The rules are now a pure `decide` step: the loader
  decides on the snapshot and, before any write, re-reads the document's
  latest version (`draft: true`) and decides again on it. Archiving works the
  same way. An untouched document isn't re-read, so the re-import cost stays
  the same; a few milliseconds between that re-read and the write are still
  unlocked.
- **Empty titles.** A draft with an empty headword gave an empty, required
  conflict title and aborted the load. Run and conflict titles now fall back to
  the import key (`titleOf`).
- **Words imported before fingerprints** are edited everywhere: in
  `isEdited` (so the save hook and the archive list agree with the loader) and
  in the migration, which marks them `edited` in words and versions. An import
  adopts one that matches Wörter (fingerprint, `edited: false`). Checked on
  Postgres: migration down and up over 101 seeded words gave 101 edited; the
  next `pnpm seed` adopted all 101 (untouched, no conflicts).
- **Conflicts on admin-archived words.** When Wörter drops a word an admin
  already archived, its open conflict is now withdrawn and the flag cleared;
  the word isn't rewritten otherwise or listed.
- The migration's unused `payload`/`req` arguments are gone (lint warnings).
- Re-timed: full import 4 min 0 s, re-import of all 15,033 words 4.6 s (7.1 s
  wall time); still one version row per word, 0 fingerprint mismatches.

## What can be learned

- Payload's update merges onto the latest version, so with drafts on, "update
  the published document" is not a thing the Local API offers: an import that
  doesn't know about drafts publishes editors' work. Reading `draft: true` and
  writing onto the draft is the safe default for any automated writer.
- A fingerprint must hash a projection, not the document: Postgres adds row ids
  to arrays, returns `null` for empty columns and doesn't keep jsonb key order.
  The projection plus a canonical serialisation made the read-back round trip
  hold without special cases.
- Comparing incoming with stored fingerprints (not incoming with current
  values) is what separates "Wörter changed it" from "an editor changed it",
  and it makes "keep mine" a one-field write.

## Known follow-ups

- #19: the conflict actions. "Take Wörter's version": apply `incomingValues`
  (with `draft: false`), set `importFingerprint` to `incomingFingerprint`, clear
  `openImportConflict`, conflict `taken`. "Keep mine": set the word's
  `importFingerprint` to `incomingFingerprint`, clear the flag, conflict
  `kept`. On a word with a pending draft both need a decision about the draft.
- A word with an unpublished draft that only touches Bangla still counts as
  edited, so Wörter's changes wait (as a conflict) until the draft is
  published or discarded.
- An admin who restores an import-archived word by hand leaves
  `archivedByImport` set; it only matters if Wörter later brings the word back
  (then it is restored, which it already is).
- Later content collections (#20–#34) declare an `ImportedCollection`, add the
  bookkeeping fields and the hook, and add their slug to `bundleCollections`
  (which the conflict and run relationships follow).
