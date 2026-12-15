# Issue 106 Implementation Log: learners delete their account and download their data

## What was achieved

- **Delete your account**, on the settings page: it says what goes and that it
  can't be undone, then asks for the password and a tick. The account and
  everything that belongs to it go at once, every device is signed out, and the
  home page confirms it.
- **A wrong password** changes nothing and counts toward the login lock. While
  the account is locked, the right one is refused too.
- **The last active admin can't be deleted**, in the settings or in the admin
  area, one at a time or in bulk. Of two who leave at once, one stays.
- **Feedback has a sender**: the account that was signed in when it was sent. When
  that account is deleted the feedback stays, without the sender and the address
  they gave. Feedback of visitors is left alone, whatever its address. Documents an
  editor worked on stay without their name.
- **Download your data**: one JSON file with the profile, vocabulary, review cards
  and log, exercise results, done and read marks, progress snapshots and own
  memory hooks, and the feedback sent while signed in. Words, sentences, topics and exercises are named in it.

## How it was implemented

- `src/features/account/account-data.ts` lists every field that can point at a
  user, with what happens to it. `removeAccountData` (before: `removeLearnerData`)
  deletes from that list, one statement per collection instead of one per
  document.
- `AccountService.deleteOwnAccount` runs Payload's own login and delete in one
  transaction, one account at a time per process.
- `keepLastAdmin` runs before the operation, on the whole selection: a bulk delete
  commits what it did for documents its later hooks refuse, and Payload deletes the
  preferences of every selected user, refused or not. So a selection with the last
  active admin in it is refused whole. Admins wait for each other on an advisory lock.
- `keepDeletedUsersDeleted` wraps the database adapter: an update of a user locks
  the row and writes nothing when it is gone.
- `own-data.ts` reads 1,000 documents at a time at depth 0 and looks names up per
  page. The route is `/{locale}/settings/data`, outside `/api` (#104). It has
  the security headers of a file, not of a page (#108).
- `feedback.sender` is set by a hook from the session. The form now sends a report as
  the learner, so the rate limit and the schema, which let everybody signed in past,
  let only admins and editors past.
- Migration `issue_106_feedback_sender`: one column, empty for feedback that exists.

## Tests added

- `account-data.test.ts`: the lists against the Payload config; every field of an
  account is in the download or left out on purpose.
- `account-deletion-postgres.test.ts` (real Postgres): every table filled for two
  learners, the whole database compared before and after; wrong, empty and locked
  passwords, twelve wrong ones at once; a failure halfway; two devices; a second request, a login and a new
  word while the deletion runs; feedback and editors' work; the last admin.
- `account-download-postgres.test.ts` (real Postgres): the content, nobody else's
  data (an admin's access reads everybody's), no secrets, an archived word, an
  empty account, 20,000 review log entries read and deleted.
- `feedback-sender-postgres.test.ts` (real Postgres): a sender in the body of a POST as
  visitor, learner, editor and admin; changing it later; a copy; the form.
- `migration-issue-106.test.ts` (real Postgres): down and up with feedback in the table.
- `delete-account-form.test.tsx`, `actions.test.ts`: each refusal in both languages;
  the account comes from the session.
- `tests/e2e/account.spec.ts` in English and Bangla, the deletion by keyboard;
  with no policy error on the way, and the download's headers; `private-hosts.spec.ts`
  does both on a public host.
- `form-card.test.tsx` (#93): a key pressed the moment the answer shows.

## What can be learned

- **A deleted account could come back.** Payload writes a user's sessions with
  `INSERT … ON CONFLICT DO UPDATE` from a copy it read before. A login that waited
  for the deletion then inserted the user again, email and password hash included.
- **The database's foreign keys don't clean up everything.** Deleting a user removed
  the links of their admin preferences and edit locks, not the rows.
- **A transaction that calls something which opens a second connection can lock up
  the pool.** Payload counts a wrong password outside the caller's transaction, so
  ten wrong passwords at once left every request waiting.
- **An email address somebody signed up with is no proof that it is theirs.** The first
  version matched feedback by address: it missed an earlier address, and anybody could
  have removed a reporter's address by signing up with it and leaving.
- **"Signed in" stopped meaning "editor" when learners got accounts.** Two old checks
  still read it that way.
- **`beforeOperation` runs before Payload checks access.** A hook that looks at the
  visitor's `where` there must first ask whether they may do this at all, or its
  answer tells them what they selected.
- **A test that waits for "some lock" has to say in which database.** The import race
  test looked at the whole server and went on too early when the deletion tests
  waited for locks next to it.
- Comparing the whole database before and after finds what a list of tables to
  check would miss.

## Known follow-ups

- Feedback from before the `sender` field names nobody, also when somebody signed in
  sent it: it isn't in a download and keeps its address. An admin can delete it.
- The feedback form doesn't say that a report of somebody signed in names them.
- An admin demoted or suspended at the moment another one leaves is not covered:
  the rule is about deleting.
- The learning options of a visitor and the support language stay in the browser's
  cookies, as after signing out.
