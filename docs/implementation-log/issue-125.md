# Issue 125 Implementation Log: a limit for failed sign-ins

## What was achieved

- **A visitor may fail 20 sign-ins in 15 minutes**, over all accounts. The next
  ones are refused without checking the password, with the message the sign-in
  page already had. It says nothing about whether an account exists.
- **One limit for every place a password is checked**: the sign-in page, the
  admin area, the API and the password question before deleting an account.
- **Signing in successfully uses nothing up**, so people who share an address
  don't block each other by normal use.
- Payload's lock of an account after five wrong passwords stays as it was. A
  refused attempt doesn't count toward it.
- `LOGIN_RATE_LIMIT` and `LOGIN_RATE_LIMIT_WINDOW_MS` set other numbers.

## How it was implemented

- Every password check is Payload's login operation, so two hooks on `users`
  (`collections/hooks/login-limit.ts`) see them all. `limitFailedLogins` runs
  before the operation and takes a place; `forgetSuccessfulLogin` runs after it,
  only when it succeeded, and gives the place back
  (`SlidingWindowRateLimiter.giveBack`). It is the very place this sign-in took,
  remembered by the arguments of the login, so a failure that came later keeps
  counting for its whole window. A hook on `users` that replaces the arguments
  of a login would lose the place, and the sign-in would count.
- **Count first**: taking the place and checking the limit is one step without
  a wait in between, so attempts sent at once can't get past it.
- The visitor is the hash of the address that sign-up and reports use too.
- **Our own code is not limited** when it passes no request on: the Local API
  with no headers at all, as in the seed and tests. Callers that act for a
  visitor pass the headers; the deletion of an account now does.
- The deletion form shows the sign-in page's message. No new interface texts.

## Tests added

- `login-limit-postgres.test.ts`, on a real Postgres: 20 failures over several
  accounts, another visitor, successful sign-ins, the page, API and deletion
  together, 50 attempts at once and the locks after them, unknown, suspended and
  locked accounts, calls without a request.
- `users-collection.test.ts`: the window on a set clock, the two settings.
- `sliding-window.test.ts`: giving a hit back.
- `auth.spec.ts`: the message on the sign-in page in both languages, and
  Payload's own error in the admin area.
- The deletion form and its action, and the privacy policy's text.

## What can be learned

- **`afterOperation` runs only for a login that succeeded.** Every refusal is
  thrown before it, also that of `rejectSuspendedLogin`, so no hook has to tell
  failures apart.
- `payload.login()` without headers can't be told from a script. A new caller
  that acts for a visitor has to pass them on.

## Known follow-ups

- The limit is in the memory of one process, like the others.
- While a sign-in is being checked it holds a place, so more than 20 correct
  sign-ins from one address in the same moment would refuse some of them.
