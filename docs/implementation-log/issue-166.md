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

## What can be learned

- **A loading state answers before the page does.** Next.js streams a `loading.tsx` with status 200, so a page under
  it can no longer answer 404. What decides whether there is a page belongs above the loading state.
- **Next.js takes a pushed history entry that carries its state as its own.** An entry of the same address with
  `__NA` and the tree in its state is traversed without a remount, which is what makes Back catchable on a page that
  was reached by a client-side navigation (no `beforeunload` fires there).
- **Unlayered CSS beats every layer.** Tailwind v4's utilities are in a layer, so one unlayered `*` rule outranked
  them all.

## Known follow-ups

- Folders that keep a loading state above a dynamic page (words, grammar, …) still answer 200 for a missing entry,
  like `/en/words/no-such-word`; they were outside this issue.
- Mock exam pages have no loading state: they render whole, and a missing one answers 404.
