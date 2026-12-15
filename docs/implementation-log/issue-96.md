# Issue 96 Implementation Log: images: who writes them, license, storage

## What was achieved

- **Who may write images** follows other content: editors and admins upload
  and change them, only admins delete them, a suspended account does none of
  it. Everyone can see them.
- **Accepted files**: JPEG, PNG, WebP and AVIF up to 5 MB (5 × 1024 × 1024
  bytes). The file's content decides its type. A refusal says what is
  accepted, in the admin and over REST.
- **Source and license** on every image, with the fields other content has:
  attribution (the author goes here), source link, license name, license link
  and usage notes. All optional; #86 asks for a license where it needs one.
- **`MEDIA_DIR`**: the folder the files are kept in, an absolute path outside
  the checkout. Unset or empty, it is the checkout's `media/` folder as before
  (now git-ignored).

## How it was implemented

- `collections/Media.ts`: `isAdminOrEditor`, `isAdmin`,
  `createSourceMetadataField()`, `mimeTypes` and `staticDir`.
- `collections/hooks/media.ts`, `checkImageFile` (`beforeOperation`, for
  create and update): size, then type by the file's first bytes
  (`collections/media/image-files.ts`). It gives the stored file the type and
  extension of its content: a PNG sent as *page.html* becomes *page.png*. It
  refuses a link to another server in place of a file, because Payload would
  fetch it after this check.
- `collections/media/directory.ts`: reads `MEDIA_DIR` and stops the app on a
  relative path, which would land in the checkout. Payload makes the folder on
  the first upload.
- Migration `issue_96_image_license`: five empty columns on `media`.
- README ("Uploaded images"), both example env files and the Wörter import
  runbook's backup section say where the files go and to back them up with the
  database.

## Tests added

- `media-postgres.test.ts` (real Postgres, the app's REST routes, a temporary
  `MEDIA_DIR`): visitor, learner, suspended editor, editor and admin × create,
  update, delete and read; each accepted type; SVG, renamed SVG, HTML, GIF and
  empty files; exactly 5 MB and one byte more; replacing a file; a link in
  place of a file; source and license; files written to and served from
  `MEDIA_DIR`.
- `media-collection.test.ts`: `MEDIA_DIR` unset, empty, set and relative.
- `migration-issue-96.test.ts`: the migration only adds empty columns.
- `tests/e2e/images.spec.ts`: an editor is told why a renamed SVG is refused,
  uploads a PNG in the admin, and a visitor is served it.

## What can be learned

- A collection that states only `read` gets Payload's default for the rest:
  any signed-in account. State every operation.
- Payload's admin form drops the message of a `ValidationError` on the `file`
  field and shows only that the field is invalid. An `APIError` is shown as it
  is. The browser test found this; the REST tests did not.
- `beforeOperation` runs before the access check, so the hook leaves a request
  that may not write to that check.
- New accounts are learners even through the Local API; a test that needs an
  editor sets the seed's context flag (`SEED_CONTEXT_FLAG`).

## Known follow-ups

- An image of another type stored before this change is still served, but
  changing it asks for a file of an accepted type.
- Payload reads a whole upload into memory before any check. A limit for all
  requests belongs in the reverse proxy.
- Payload re-encodes WebP and AVIF on upload, so the stored file can differ in
  size from the uploaded one.
