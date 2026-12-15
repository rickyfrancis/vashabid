# Issue 109 Implementation Log: editors save drafts only, whichever way they save

## What was achieved

- **An editor's save never changes what visitors see**: create, update, bulk
  update, duplicate or restoring a version. A save that would publish, unpublish
  or change the public document gets a 403 and writes nothing.
- **Editors' normal work is as before**: create a draft, save a draft of a
  published document, autosave, save in bulk, duplicate, restore a version as a
  draft.
- **The publication checks run before every way of publishing**: a word, grammar
  topic or scenario that is incomplete is refused for admins too, however the
  publish is asked for.
- **An admin can unpublish an incomplete document.** Imported content counts as
  reviewed (ADR 0005), so it can be public without what the checks ask; until now
  they also ran on an unpublish and refused it.

## How it was implemented

- `collections/hooks/content.ts`, `savesOnlyDraft`: the one answer to "does this
  save only write a draft version". It needs a draft request, a status in the
  data that does not publish, and none of Payload's options to publish or
  unpublish one or all locales.
- `enforceEditorDrafts` refuses an editor's save when the answer is no. It stays
  a `beforeOperation` hook: that runs once per request, before any document is
  read, so a bulk update is refused as a whole with a 403. In access control
  the request's options are not known.
- `createPublicationIntentHook` uses the same answer. The matching check
  (`beforeValidate`) also reads `_status`, which Payload has filled in by then,
  and leaves a document that is about to be a draft alone.
- No schema change, no migration. The Wörter import, the seed and other Local API
  calls with `overrideAccess` are not affected.

## Tests added

- `editor-drafts-postgres.test.ts` (real Postgres, the app's REST routes), for
  every collection that has the rule, found from the Payload config:
  - every collection with drafts has the rule;
  - an editor's refused saves: create, update, bulk update, duplicate and restore
    with Payload's options and each status, on a published document with a draft on
    top and on one never published. After each, the collection's documents and
    versions are the same as before;
  - an editor's normal work: the draft holds the change, visitors see the same;
  - an admin publishes in each way, unpublishes and restores; a document that
    lacks any one field publishing needs is refused and nothing is written;
  - the publication checks of words, grammar topics and scenarios on documents
    published without what they ask.
- `tests/e2e/editor-drafts.spec.ts`: in the admin, an editor saves a draft of a
  published word, is refused when publishing it, and restores the published
  version as a draft; a visitor sees the same word throughout.

## What can be learned

- Decide a rule about visibility by what a save does, not by how it is asked
  for, and test it by what visitors see afterwards.
- The documents in the test are made from the config: publish an empty document,
  fill the field the refusal names, repeat. Where it names none (memory hooks
  answer with a message only), the text field that changes the answer is the one.
  Memory hooks (#86) came in this way, without a fixture of their own.
- A test that lists collections from the config and then needs a database of its
  own has to load the config twice (`vi.resetModules`): the config reads
  `DATABASE_URL` when it is loaded.
- No collection has autosave switched on, so an autosave over REST adds a version
  each time instead of updating the last one.
- Editing a document in the admin locks it for five minutes against other users,
  and leaving the page does not always release it. An e2e test that cleans up as
  another user deletes with `overrideLock=true`, and with soft assertions, so a
  refused clean-up does not hide the test's own failure.

## Known follow-ups

- The admin shows editors the "Publish changes" button; pressing it is refused.
