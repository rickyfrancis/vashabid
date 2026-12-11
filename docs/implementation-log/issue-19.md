# Issue 19 Implementation Log: conflict actions in the admin

## What was achieved

- **Editors resolve import conflicts in the admin**, for every imported
  collection (words, examples, phrases, reading pool, topic tags, grammar
  topics, exercises and mistakes, learner errors, false friends, gender
  rules, batches, graded input) and for the CEFR milestones global.
- **A conflicted document is marked.** Its form shows the open conflict
  above the fields: which Wörter version brings other values and, field by
  field, what the document holds now and what Wörter brings ("Meanings 3 ›
  English terms", rich text as text, at most 50 rows with a count of the
  rest). Its list marks it *Import conflict* (next to the title) and an
  edited document *Edited*; every imported list can be filtered by both.
- **Take Wörter's version** applies the incoming values as a new version,
  so the editor's version stays in the history, refreshes the fingerprint,
  clears the edited flag and closes the conflict as *taken*, with who and
  when. The result is what a fresh import writes: the same import afterwards
  leaves the document untouched.
- **Keep mine** leaves the document as the editor has it (still edited),
  records the incoming fingerprint and closes the conflict as *kept*: the
  same import raises nothing again, a later Wörter change raises a new
  conflict.
- **The Import Conflicts list** links each conflicted document; a
  conflict's page shows the same panel with the actions while it is open,
  and how it was resolved once closed.
- **Only active editors and admins act**, checked on the server: learners
  and visitors get 403; a conflict no longer open (taken, kept or withdrawn
  meanwhile) is refused with 409 and a message saying so. Both writes run in
  one transaction, after the conflict's row is locked: two editors acting on
  one conflict at once get one success and one 409.
- **One lock per document** (fix round 2). The import, the conflict actions
  and every save of an imported document take the document's lock
  (`pg_advisory_xact_lock`) in their transaction before reading what they
  decide on: an import running while an editor keeps or takes decides again
  on what it finds (a kept conflict stays kept, a newer change is a new
  conflict with the word flagged, a taken word gets the normal update), and
  an editor's draft saved while *Take* writes is never published.
  A save that read the document before *Take* wrote waits for the lock and
  then writes the content it read: last writer wins, by design, as with a
  form opened before the take. Its bookkeeping is the take's, so the
  document is saved as edited; the import leaves it alone and the editors'
  filter shows it.
- **An action answers the values the editor saw.** The buttons send the
  fingerprint of the incoming values shown; when an import has replaced them
  since the page was loaded, the action is refused (409, "Wörter brought
  newer values…: reload") instead of applying or dismissing values nobody
  saw (fix round 1).
- **Restoring a version works with the import** (carried over from #18's
  review, and a second problem found on the way): a version restored as a
  draft counts as edited, and a restore keeps the import key, fingerprint
  and measured figures, which Payload used to drop from the restored
  version.
- **An API update keeps the words of an example.** Found while checking the
  diff on a word with collocations: any update through the API that left a
  word's relations out emptied the words of every collocation's and fixed
  preposition's example (used by "hide vulgar and offensive words"), and
  the next conflict listed each of them as a change.

## How it was implemented

- **One action, generic over the conflict** (`conflict-actions.ts`,
  `resolveImportConflict`). The conflict names its collection (or global)
  and document; a registry (`imported-rules.ts`) gives each collection's
  `ImportedCollection` (and each global's `ImportedGlobal`). Take writes
  `incomingWrite(incomingOf(rules, conflict.incomingValues))`, the same
  function the update rules' `decide` now uses for an unedited, changed
  document, so the two cannot drift. Keep writes only the fingerprint and
  its fields. The fingerprint is recomputed from the stored incoming values
  with the collection's `importedValues`, which also gives the fields it
  covers.
- **Drafts**: a document with an unpublished draft gets the write on its
  draft, like every import write. Editors only save drafts
  (`enforceEditorDrafts`), so an editor's conflict is usually on a draft and
  an editor's *take* waits, like their other work, for an admin to publish.
- **REST endpoints** on the Import Conflicts collection
  (`conflict-endpoints.ts`): `POST /api/import-conflicts/:id/take` and
  `/keep`. Each starts a transaction (`initTransaction`), passes the request
  to every Local API call, commits, or rolls back on any error; refusals
  come back as 403/404/409 JSON with the message.
- **Globals**: `loadImportedGlobal` now records an import conflict document
  for an edited, changed global (no document link; `collection` names the
  global), refreshes it on newer values and withdraws it when it no longer
  applies, as for a collection document. The only such global is the CEFR
  milestones; the outside link templates take no part in the rules.
- **The diff** (`conflict-changes.ts`, `conflictChanges`): both sides read
  through the collection's `importedValues` and compared canonically
  (`canonicalJson`, key order ignored); groups and list rows are followed to
  the changed field, a list of plain values is one value.
- **The view-model** (`conflict-view.ts`): a document's or global's open
  conflict, or a conflict by id, with its changes and the link to its
  document.
- **Admin components** (`src/components/admin/import-conflicts/`): a UI
  field that is a server component (`ImportConflictBanner`) placed first in
  every imported collection by `withImportConflictAdmin`, applied once where
  `payload.config.ts` lists the collections (so no collection file had to
  change) and on the CEFR milestones global; `ConflictPanel` (presentational,
  shared with the conflict page), `ConflictActionButtons` (client: posts,
  shows a refusal, reloads), `ImportMarkCell` for the list marks and
  `ConflictDocumentCell` for the Import Conflicts list.
- **The conflict records who and when** (`resolvedBy`, `resolvedAt`,
  read-only), and its `document` is required only for a collection.
- **Restore** (`collections/hooks/imported.ts`): Payload's `restoreVersion`
  runs the change hooks on the old version's data, after field access has
  removed what the user may not write, and only afterwards sets the draft
  status. The edited-flag hook now fills every field the restored data lacks
  from the document as it is now (groups and rows by id), so a restore
  changes only what the user could change, and treats `?draft=true` on a
  restore as a draft.
- **Nested import-only fields** (`collections/nested-fields-kept.ts`): when
  an update leaves an array out, Payload copies the stored rows only one
  level deep, so a row's group is shared with the stored document; field
  access then deletes an import-only field from that group in both, and the
  fallback to the stored value finds nothing. A field `beforeValidate` hook
  deep-copies the value of every array or group holding such a field before
  Payload goes into it; applied to every collection and global in the
  config.
- **Migration** `20261211_223536_issue_19_conflict_actions`: the two
  columns, their foreign key and index, and `cefr-milestones` in the
  conflict's collection enum. The generated `down` cast the enum back with
  conflicts on the global still there; it now deletes them first.

## Tests added or updated

- `conflict-actions.test.ts` (fake Payload, loads through `loadBundle`):
  take (values, fingerprint, version row, history, who/when; re-import
  untouched), keep (still edited; same import untouched; later change → new
  conflict), refusals (learner, visitor, suspended editor: 403; taken, kept,
  withdrawn: 409; unknown: 404), an admin may act, a draft gets the write and
  nothing is published, the topic tag adopted by name (both actions), the
  CEFR milestones global (conflict document, take, keep, withdrawn).
- `conflict-changes.test.ts`: changed fields only, lists, groups and rows by
  path, rich text, key order, flags.
- `conflict-view.test.ts`: a word's open conflict and its changes, nothing
  without one or once resolved, the conflict page's document link and
  resolution, a global's conflict.
- `conflict-lock.test.ts` (real Postgres where `DATABASE_URL` is set, as in
  CI; a schema of its own): two transactions interleaved, the second waits
  for the first and sees the conflict closed, or its newer incoming values.
- `import-races.test.ts` (real Payload on a database of its own, created
  and dropped by the test, where `DATABASE_URL` is set): each test pauses
  one party right after a chosen read and runs another meanwhile — keep or
  take while an import runs (same and newer values), an import while keep
  waits, an editor's draft while take writes. All five failed on round 1's
  code.
- `conflict-endpoints.test.ts`: one transaction committed, 403 with nothing
  written, 409 with the message, rollback on a failed write.
- `import-conflicts.test.tsx`, `conflict-banner.test.tsx` (React Testing
  Library): the panel, the 50-row cap, a closed conflict, the buttons
  (request, refusal shown), the list marks, the document cell, the banner and
  the conflict page over the fake Payload.
- `import-conflict-admin.test.ts`, `import-conflicts-collection.test.ts`,
  `cefr-milestones-global.test.ts`: the banner on every imported collection
  and the global, the mark column, the endpoints, the new fields.
- `words-collection.test.ts`: a version restored as a draft is edited; a
  restore keeps the fields the user may not write.
- `nested-import-only-fields.test.ts` (Payload's own field traversal,
  `beforeValidateTraverseFields`): an update leaving the collocations out
  keeps the example words, also in the stored document; rows sent keep the
  stored words; Payload alone loses them; the configured Words collection
  keeps them.
- `migration-issue-19.test.ts`: the down deletes the global's conflicts
  before narrowing the enum.
- E2E `import-conflicts.spec.ts` (production build, seed fixture, the real
  `import:worter:load` on a changed copy of the fixture): an editor edits two
  words, an admin the topic tag *Essen und Trinken*; the re-import raises
  three conflicts; the words list marks and filters them; on *nein* the form
  shows the conflict and the incoming English terms, *Take Wörter's version*
  applies them and the editor's version is in the history; on *jetzt* *Keep
  mine*; the tag's conflict is taken from the Import Conflicts list; the same
  import raises nothing, a later change to *jetzt* raises a new conflict;
  learners and visitors get 403, a closed conflict 409; take and keep sent
  at once give one 200 and one 409 and the document matches the winner; a
  re-import while the form is open makes *Take* refused until a reload
  shows the newer values; a version restored
  as a draft is edited, keeps its import key, and a re-import finds it.

## Verification

- Fresh `vashabid_t19`: `pnpm lint` clean; `pnpm test:unit` 293 files,
  2591 tests passed; `pnpm build` passed; `pnpm seed` passed; production
  server with `pnpm test:e2e --workers=1`: 255 passed (4.3 min).
- Migration on Postgres with push off: main's migrations as batch 1, this
  one as batch 2, seed; a conflict on the CEFR milestones global taken, one
  left, `migrate:down` (the global's conflicts deleted), `migrate` again and
  seed.
- Snapshot (`local:589528229615`) imported into the seeded database:
  40 min 21 s (words 969 s, examples 1083 s, phrases 242 s, reading pool
  110 s; peak 2.3 GB). Created 14,922 words, 131,717 examples, 14,900
  reading-pool sentences, 14,114 phrases, 150 batches, 52 grammar topics,
  775 exercises, 1,037 mistakes; 1 conflict: reading-pool *Ich beobachte
  wilde Vögel.*, a sentence the e2e run had edited and the snapshot changes
  (its token links).
- Re-import of the same snapshot: 2 min 35 s, everything untouched (15,033
  words, 133,417 examples, 15,100 reading-pool sentences, 14,979 phrases,
  …) except that sentence, still the one open conflict, without a new
  version. After *Take Wörter's version* on it (74 ms over REST) a third
  load: 2 min 36 s, all 13 collections untouched, no conflicts.
- Admin on full data (production build, first/second load): Import
  Conflicts list 426/191 ms, the conflicted sentence's form with the
  conflict 253/214 ms, the form of *sein* 461/316 ms, the words list
  345/299 ms, filtered by open conflict 256/203 ms or edited 230/210 ms.
- After the per-document lock (fix round 2) and the merge of main (#42),
  on a fresh database with main's migrations and this one: `pnpm lint`
  clean; unit 296 files, 2615 of 2616 passed (the known timeout below;
  it passes alone, with the race and lock tests: 17 of 17); `pnpm build`,
  `pnpm seed` passed; e2e `--workers=1` 258 passed (5.2 min). Snapshot
  import 44 min 37 s (load average 7.1 at its start), re-import 2 min 38 s
  (load average 4.7 before, 6.7 after; peak 3.0 GB): every collection
  and both globals untouched except the e2e-edited sentence above, still
  its one open conflict.
- Migration regenerated after the merge (`20261211_223536`): the same SQL,
  the down patched again; the global-conflict check above repeated
  (up, a conflict on the CEFR milestones, down deletes it, up, seed).

## What can be learned

- Payload's `restoreVersion` is not an update: it runs the change hooks on
  the old version's data with access-denied fields already removed, saves a
  draft restore only as a version, and sets the draft status after the
  hooks. Any field written only by a system (`access.update: () => false`)
  is lost on restore unless a hook puts it back.
- Sharing the apply step (`incomingWrite`) between the import and the take
  action is what makes "take, then re-import → untouched" hold by
  construction rather than by testing every field.
- In Playwright Test, API requests run in the test worker's own event loop:
  a synchronous child process longer than the server's keep-alive timeout
  makes the next request reuse a socket the server closed ("socket hang
  up"). Run such commands asynchronously.
- A UI field rendered as a server component gets `payload`, `user`, `id` and
  `collectionSlug`, enough for a read-only panel without client fetching; a
  config-level transform puts it on every imported collection without
  touching their files.

## Known follow-ups

- The diff shows a relationship as its id ("Token links 2 › Word: 914");
  the related document's title would read better.
- The conflict panel reloads the page after an action; an unsaved edit in
  the form is lost (the buttons say what they do; the editor saves first).
- An editor's *Take* lands on their draft and waits for an admin to
  publish, like their other work.
- Global conflicts are not listed on an import run (the run counts them).
- The import conflicts list shows a conflict whose document was deleted as
  "Words (deleted)", without a link (fix round 3).
- `load-examples.test.ts` "Wörter drops the learner sentence…" takes
  2.5 s alone and over the 5 s timeout when the whole unit suite runs in
  parallel on a loaded machine (also on main's code).
