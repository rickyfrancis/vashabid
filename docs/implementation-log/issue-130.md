# Issue 130 Implementation Log: private installations

## What was achieved

- **Sign-up can be closed** (`SIGNUP=invitation`). Only an admin makes accounts then, whichever way somebody tries. The
  sign-up page says so, and no link leads there.
- **An admin invites people.** They make the account without a password; the person gets an email in their interface
  language with a link that works once, for 7 days. With it they choose a password, which confirms their address too.
  The account in the admin area shows how the invitation stands and can send it again.
- **A site can be for members only** (`MEMBERS_ONLY=true`). Everybody else gets the sign-in page, and afterwards the
  page they wanted. Every answer tells search engines to list nothing.
- **An admin can switch features on for one account**: the exam area and AI. `hasFeature` tells the rest of the code.
- **Without the settings the site is as it was.** A value that makes no sense stops the app at start.

## How it was implemented

- `src/lib/private-installation` reads the settings, checks return addresses, and closes the site. See "Private
  installations" in `docs/architecture.md`.
- **Members only is decided in `proxy.ts`, on every request**, for every address that is not on a short list of open
  ones. It checks the session's signature and end, and asks the database whether the session is still there and the
  account active. So signing out, a suspension and a deletion count from the next request.
- **The API checks in its own route file**: large uploads pass the proxy by.
- **Closed sign-up is one hook** that every way to make an account goes through. Pages and links only follow it.
- **An invitation is a third kind of account link** (#107). The link is made in the transaction of the new account, the
  email goes out after the answer. The server gives the account a random password, whatever the request says.
- **`MEMBERS_ONLY=true` closes sign-up too**, whatever `SIGNUP` says: otherwise anybody could make themselves a member.
- **Features are not in the session token**, so a change counts from the next request. Only admins can read the field;
  learners see theirs in the download of their data.

## Tests added

- `settings`, `return-address`, `members-only` (every page of the site against the list), `features`, `signup-links`,
  `invitation-field`, `auth/actions`, and more of the legal texts.
- On a real Postgres: `closed-signup`, `member` (forged, expired and ended sessions, suspended and deleted accounts),
  `closed-api`, `invitation`, `features`, and the migration (`migration-issue-130`).
- `tests/e2e/private-installation.spec.ts`, on the production build with the settings on: every page as a visitor, other
  spellings of an address, Next.js's own requests, every server action, sessions that ended, the way back after signing
  in, and the whole invitation in both languages.

## What can be learned

- **Payload's create form can't go without a password.** Its two fields are hidden and filled instead. The form empties
  its fields once after it is first shown, and React puts both changes into one step: a component that watched only
  whether the fields are filled never noticed. A fake form in the unit test had hidden that; the browser showed it.
- **A login that overlaps a suspension undid it**, as Payload writes the whole user back from a copy read before. #107
  had found this for addresses. The same guard covers the role, the status and the features now (`old-decisions.ts`).
- **A redirect at the end of a server action is fetched by Next.js itself.** Signing out led to the home page, which is
  closed to a visitor: the browser showed the sign-in page under the address of the home page.
- **The generated `down` failed while an invitation was open**, as the old type has no such value. Again only a run on
  a real Postgres with such a row showed it.

- **"Sent" was said too early.** The admin page took the stored link for a sent email. Between the two lie a mail server
  and an app that can stop, so the link now says itself what became of its email.
- **A redirect is a bad answer to a server action.** It left the page, and with it the answers to an exercise that the
  page was about to offer to save again. Now the action fails with a message the page can tell apart.
- **`/api` alone is not the API** but, for Next.js, the home page in a language called `api`. The matcher's exception for
  large uploads let it through. Next.js's own matcher in a unit test shows such gaps.

## Known follow-ups

- Redirects that Next.js makes before the proxy (`/en/words/`, `//en/words`) don't carry `X-Robots-Tag`. They show
  nothing, and the address they lead to has it.
- An uploaded image can be opened without an account by whoever knows its address: the image optimizer fetches it so.
