# Issue 166 Implementation Log: fixes from the UI/UX audit

## What was achieved

- **Leaving Hören while a recording plays asks first.** In a mock exam, a link of the site and Back within the site
  open a dialog while a recording plays: "Leave while the recording plays?", with the recording's number and that it
  counts as played. Stay has the focus; Escape stays. Closing the tab, reloading or leaving the site gets the
  browser's own question. Nothing asks before or after a recording. Back on the page, it says which recording played
  while the learner was away, once. Each recording still plays once.
- **Every failed sign-in says that signing in pauses after several wrong tries** (five, for ten minutes), with "Set a
  new password" next to it. The wording is the same for an address with an account and without one. A password reset
  already lifted the lock (`reset-postgres.test.ts`); nothing changed there.
- **Sessions last 30 days and go on while they are used.** A signed-in page whose token is at least a day old asks the
  site to renew it, at most once a day, with Payload's own refresh; the cookie keeps its flags (`HttpOnly`,
  `SameSite=Lax`, `Secure` with `HTTPS_ONLY`). The privacy policy says so.
- **An address with no page answers 404**, also a missing exam task (`/en/exam/practise/listening/999999`). In the
  exam area, the not-found page leads back to the exam overview; for an account without the exam feature it is the
  site's own not-found page, as before.
- **Exam pages no longer jump while they load.** Overviews and tasks have loading states in the frame of an exam page,
  about as tall as the page that follows. The layout shift of a cold load is under 0.05 on a phone and a laptop.
- **A page preloads only the Latin fonts every page uses** (Geist and Newsreader). Geist Mono and the Bangla fonts
  load when a page uses them.
- **Border colours of utilities apply.** The default border colour is in the base layer, so focus borders, a chosen
  answer's edge and the gap selects of Lesen 5 show the colours their classes give.
- **A dictation's noun without its capital letter is a mistake**, with its own note ("donnerstag: capital letter:
  Donnerstag"). Other differences are as before; the first word of a sentence keeps its rule.
- **The logo links' accessible names begin with the text they show**: "Vashabid. Home".

## How it was implemented

- `mock/leave-guard.tsx`: while `playing`, a click listener on the document in the capture phase stops a link that
  leaves the page (not a new tab, a download or a place on the page) before Next.js sees it, and opens a native modal
  `<dialog>`; Leave goes with `location.replace`, so that Back comes to the page once. For Back, it pushes an entry of
  the same address in front of the page (with Next.js's own history state, so the router takes it as it is); a
  `popstate` to the entry under it asks, and Stay pushes it again. When the recording ends, the entry goes with
  `history.back()`. `beforeunload` is listened to only while a recording plays.
- `mock-screen.tsx` keeps the recording that plays in `localStorage` (`vashabid-mock-away-<mock>`) until it ends on the
  page; one still there when the page opens played while the learner was away. It goes once said, and with the end of
  Hören.
- `auth/sign-in-rules.ts` holds the lock (attempts, minutes) and the session's length for `Users` and the texts.
  `SessionKeeper` renews a token older than a day with Payload's `refreshOperation`; the layout renders
  `RenewSession`, which posts to `/[locale]/session`, only then.
- Not found: a `loading.tsx` above a page sends 200 before the page calls `notFound()`. The site-wide one became one
  per folder (`SiteLoading`), the home page moved into a `(home)` group, and the exam area has none above its pages:
  each task folder has a layout that asks for the task before its loading state (`examPageGate`, with lookups in
  `page-lookups.server.ts` cached for the request, so the page asks once), and the overviews sit in `(overview)`
  groups behind a layout that only checks the feature. `exam/[...rest]` makes every other exam address a 404 inside
  the exam layout.
- Fonts: `preload: false` on Geist Mono, Noto Sans Bengali and Noto Serif Bengali.
- `globals.css`: `* { border-color }` inside `@layer base`.
- `dictation/check.ts`: a word of the expected text that begins with a capital and starts no sentence is a noun; the
  same word written without it is marked `capital`.
- Header and footer: `aria-label="Vashabid. Home"` (translated).

## Tests added

- `mock-screen.test.tsx`: the dialog, Escape, Leave, `beforeunload` only while playing, the note on return, once, and
  none for a recording heard to its end; `exam-mock.spec.ts`: the same in a browser on a phone, with Back and the
  browser's question.
- `login-form.test.tsx`, `auth.spec.ts`: the pause in every failure, five wrong passwords.
- `session-keeper-postgres.test.ts`, `session-route.test.ts`, `auth.spec.ts`: renewed after a day for 30 days, the
  cookie's flags, not renewed within a day, nothing for a suspended or ended session.
- `public-home.spec.ts`, `exam-area.spec.ts`, `private-installation.spec.ts`: 404 for unknown addresses and missing exam
  tasks, the way back to the exam overview.
- `exam-loading.spec.ts`: the layout shift of five exam pages, cold, at 360 and 1280 pixels.
- `public-home.spec.ts`: the preloaded fonts, the logo links' names.
- `auth.spec.ts`, `exam-reading.spec.ts`: the computed border colour of a focused field and a chosen answer, light and
  dark.
- `check.test.ts`, `dictation-screen.test.tsx`: nouns, the first word of each sentence, the note.

## Review round 1

- **404 also outside the exam area**: a missing word, phrase, grammar topic, scenario or batch (and its reading page)
  answers 404. List pages moved into `(list)` groups; each page that finds an entry has a layout beside its loading
  state that asks for it with the page's own cached lookup; `forgot-password` likewise without email settings.
  `site-loading.test.ts` checks that no page that may call `notFound()` sits under a loading state without such a layout.
- **Mock and recording pages** have loading states again, each behind a gate (`examPageGate`, `examPageGateOf`);
  `loading-states.test.ts` checks that every exam page has one, with a layout beside it.
- **Dictation**: the list and the page count the same checks, made again from what was written (a check kept before
  #166 is judged as today). A word after `:`, an opening quote or a line break may begin a sentence; a hyphenated noun
  without its capital is one mistake.
- **Session renewal** decides on the cookie alone, verified with the site's secret (an `Authorization` header is not
  passed on), and on the session row, read after locking the user's row: once a day, and not 90 days or more after
  signing in (`sessionRules.signInAgainAfterSeconds`). A sign-out meanwhile waits and is not undone. The e2e test runs a
  second server on the same database with its clock two days ahead (`tests/e2e/support/clock-ahead.mjs`), so nothing
  is forged.
- **Sign-in timing**: an unknown address, a locked account and an account without a password cost a PBKDF2 hash with
  Payload's parameters, as a wrong password does.
- **The Hören guard**: a change of language asks too (`src/lib/leave-question.ts`, used by the language switcher);
  Back with nowhere to go leaves for the exam overview; the page tracks the entry it pushed, so it goes when a
  recording stops even after `router.refresh()` replaced its state; nothing is pushed after the guard is gone. Any
  page of the mock exam after Hören forgets what the browser kept of Hören (`ForgetHoeren`).

## Review round 2

- **Sign-in timing** moved into a `beforeOperation` hook of the users (`collections/hooks/sign-in-timing.ts`), so it
  covers every way in (the sign-in page, the admin area, `POST /api/users/login`) and a blank password, which Payload
  refuses before any lookup. The hook looks the address up as Payload will and hashes for nothing where Payload will
  refuse without a hash. `AuthService.login` does nothing of its own any more.
- **Sessions end 90 days after signing in**: a renewal is allowed only while the renewed session still ends by then
  (`mayRenewSession`, the last renewal on day 60). Payload's own `POST /api/users/refresh-token` keeps to the same rule
  in a `beforeOperation` hook (`collections/hooks/session-end.ts`).
- **Dictation**: only a quote after a space or a line break opens a sentence; after an apostrophe or a closing quote a
  noun still needs its capital. A hyphenated word is one word: without one of its capitals it is one mistake.
- **`revalidatePath`**: every call names its route groups; `revalidate-paths.test.ts` checks that a `page` path has a
  page and a `layout` path has pages below it (Next.js derives a layout tag for every folder of a page's path, with or
  without a layout file).
- **The Hören guard**: whether Back has an entry to go to is read from `history.length` right after the guard's push
  (the push drops the entries ahead), not from a timer; a change of language leaves from the page's own entry; on
  cleanup the guard's entry goes only while the page is still at its address.

## What can be learned

- **A loading state answers before the page does.** Next.js streams a `loading.tsx` with status 200, so a page under
  it can no longer answer 404. What decides whether there is a page belongs above the loading state.
- **Next.js takes a pushed history entry that carries its state as its own.** An entry of the same address with
  `__NA` and the tree in its state is traversed without a remount, which is what makes Back catchable on a page that
  was reached by a client-side navigation (no `beforeunload` fires there).
- **`router.refresh()` replaces the history state.** Next.js writes `{ __NA, tree }` without other keys, so a mark of
  one's own in `history.state` does not survive it; the address does.
- **Unlayered CSS beats every layer.** Tailwind v4's utilities are in a layer, so one unlayered `*` rule outranked
  them all.

## Known follow-ups

- Old-format password hashes cost less than the hash for nothing; they are upgraded on the next sign-in (accepted in
  review).
