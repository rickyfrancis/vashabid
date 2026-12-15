# Issue 107 Implementation Log: password reset and address confirmation

## What was achieved

- **A forgotten password is no longer the end of an account.** "Forgot your password?" on the sign-in page sends a link
  that works once, for an hour. Setting a new password signs out every device, lifts the wrong-password lock and sends
  a short notice.
- **After sign-up an email asks to confirm the address.** Nothing waits for it: a note above every page stays until the
  learner has done it, with a button to send the link again.
- **Emails in the account's language**, English or Bangla, as text and HTML.
- **No page, answer or time says whether an address has an account**, and a slow or broken mail server holds nobody up.
- **Without email settings the site is as it was.** A half-filled set stops the app at start.

## How it was implemented

- `src/lib/email` reads the settings and sets up Payload's Nodemailer adapter. TLS is required, except for a mail
  catcher on the same machine.
- `src/features/account-links` has the rest: `links.ts` (one-time links, stored as a hash), `limits.ts`, `emails.ts`,
  `service.ts`, the server actions and the pages. See "Confirmed addresses and account links" in `docs/architecture.md`.
- **Payload's own reset is replaced**, on both routes. It stored its token as it is, built the link from the request and
  sent before it answered. The admin's "Forgot password" page now sends our link.
- **After the answer**: the actions call the service in `after()`. Until then nobody has looked for the account.
- **The day's count is one row in the database**, raised by one statement, as a free plan has a daily quota and a restart
  must not forget it.
- **The migration** takes editors and admins as confirmed and learners as not, and deletes the tokens Payload had kept.

## Tests added

- `src/test/mail-catcher.ts`: a small SMTP server for the tests. It can accept, refuse, or never answer.
- `settings.test.ts`, `adapter.test.ts`, `emails.test.ts`, `actions.test.ts`.
- On a real Postgres: one-time use under two requests at once, expiry, replacement, foreign links, sessions and lock
  (`reset`, `confirm`), the limits (`limits`), mail servers that fail (`failures`), the admin's page (`admin-forgot`),
  open links when an account is deleted, and the migration on existing accounts (`migration-issue-107`).
- `tests/e2e/account-links.spec.ts`, on the production build: the whole way in both languages, dead links, two tabs,
  the headers, another host, limits, failing mail servers, the app's log, and the site without email.

## What can be learned

- **Payload's login writes the whole user back**, from a copy read before the password check. A login that overlapped a
  reset brought the old password back. Only a test with both at once showed it. The same copy took back a confirmation,
  an admin's untick and a change of address. Those always run the collection's hooks, which login and logout don't: a
  hook notes the change, and any other write keeps the address and its confirmation as they are (`old-address.ts`).
- **A custom endpoint gets no parsed body.** Payload does that for its own endpoints only (`addDataAndFileToRequest`).
- **A test must not need the tests before it**: the one on the log first did, and would have failed on a retry.
- **An app under test may never stop by itself.** Next.js waits for open connections, and a browser holds some on which
  it never sends anything. A test that stopped its app with a page open timed out now and then; `startApp` ends the app
  after three seconds.
- The generated `down` drops constraints after a `CASCADE` has taken them, as in #97. Running up, down and up again on a
  real Postgres finds it.

## Known follow-ups

- Sign-up still says when an address has an account. Hiding that needs a sign-up that waits for the confirmation.
- The hourly limits are counted per process, like the site's other limits.
- An account made over the API gets the note, not the first email. Learners cannot reach the API on a public host, and the
  note offers the email.
- Pages need JavaScript to show: the site's loading state hides them until then.
