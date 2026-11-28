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

VERIFICATION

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
