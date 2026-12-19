# Issue 170 Implementation Log: behaviour changes in the exam area and account flows

Slice 3 of the interface redesign (spec #167). Six behaviour changes that go live directly, with today's look.

## What was achieved

- **Exam home.** An account whose goal is the exam lands on `/{locale}/exam` after signing in (already so, #136), after
  setting a password from an invitation or a reset link, and from the logo of the site's header. The test is the one the
  exam area uses to show itself: the exam feature, and a profile whose focus is not switched off.
- **Inside the exam area.** The plan on Today opens word review, grammar and shadowing with `?from=exam`. Those three pages
  then stand in the exam header, with a link back to the exam overview. Opened any other way, they are as before.
- **Plan auto-tick.** Finishing a task ticks the entry of today's plan that leads to it: a hand-in of Lesen or Hören, a
  speaking task kept as done, a letter handed in, a test "Leben in Deutschland" handed in, a grammar topic marked as done.
  Opening a task ticks nothing, and a tick or untick by hand holds for the day. Only the learner's own hand-in with an
  answer before the deadline counts, not the one the end of the time makes. A plan that begins later in the day is ticked for what was
  already finished.
- **Sign in from mail links.** Setting a password from an invitation or a reset signs the account in through the
  site's own sign-in (same cookie, same lock checks) and leads to its home. The link's one use and the end of every other
  session stay. The form names the account, masked (a name of one or two characters is hidden whole). An invited account that has not done the onboarding is led there.
- **Recordings by themselves.** Under exam conditions (Hören as in the exam, and the mock exam) the recording starts when
  the time to read is over, with a visible count-down for the last five seconds and an announcement for a screen reader.
  Practice keeps its Play button. A browser that does not start it says to press Play.
- **Speaking without a transcript.** Where no speech service is there, the page of a speaking task lets the learner
  record, play back and compare with the model answer, on the device; a recording keeps the task as practised. A
  recording whose transcript failed offers the same beside its retry.
- **Today** has "Continue" on top, leading to the first entry that is not ticked yet.

## How it was implemented

- **Sign in from mail links**: `AccountLinkService` returns the account of an accepted invitation too; the actions' `leaveForm`
  ends this browser's old session, then calls `AuthService.login` with the new password and the request's headers, sets
  the cookie, and redirects to `landingPage`. If the sign-in does not take (locked, suspended) it ends on the old page
  without the token, which points to the sign-in form, so a failed sign-in is never worse than before. The reset ends the
  other sessions before the sign-in begins, in the same order as before, so no session that the reset ended comes back.
- **Logo**: the layout asks `findExamFocus` for accounts with the exam feature and passes `examHome` to the shell.
- **Exam frame**: `origin.ts` holds the list of origins (one name today) and the pages that may use it. The header
  switch reads `from` with `getAll`, so two values name nothing, and shows the exam header only on those pages.
  `BackToExamFrom` checks the feature on the server too, so a visitor, or an account without the exam, gets nothing.
- **Auto-tick**: `tickFinishedTask` (in `today-service.ts`) reads the stored plan, plans the day as Today does, and
  ticks only if an entry of that kind leads to this very task and the learner has not touched it. `tickUnlessHeld` is one
  SQL update (`jsonb_build_object(kind, true) || ticked`, where what is there wins), so it cannot overwrite a hand's untick,
  also when two requests meet. The service of tasks with items takes an optional "finished" callback; the speaking action,
  the letter hand-in, the test of Leben in Deutschland and the grammar mark call `tickFinished`, which never fails and
  logs only the kind of an error.
- **Auto-start**: `ExamPlayer` plays when its phase becomes ready after it was reading, and tells the page that it
  played only when the browser let it. A browser that refuses leaves the old button. The live region for "starts soon"
  is there before it has text.
- **Speaking fallback**: `PracticeView.task.steps` carries the model answers (with a speech service only for answered
  steps), except in a mock exam. `LocalPractice` uses
  the shared `useRecording` hook, keeps the blob in the page and sends nothing; the first recording of a visit calls
  the existing `finishSpeakingTask`, with a button left for a retry.
- **Finished before the plan**: `finished-today.server.ts` reads the day's attempts, letters and grammar marks when a
  plan begins.
- **Answers during a request** (`use-attempt.ts`): the page says "saving" for what was given while a request was on its
  way, and sends it when that one ends.

## Tests added

- Unit: `account-links/actions.test.ts` (sign-in after a link, fall back when it does not take), `exam-header.test.tsx`
  (logo, exam frame by origin), `origin.test.ts`, `back-to-exam-from.test.tsx`, `today-page-content.test.tsx` (origin
  links, Continue), `listening-screen.test.tsx` (auto-start, count-down, a browser that refuses, no start without time to
  read), `practice-screen.test.tsx` (the fallback, in both languages, failed transcript), `writing/answer-request.test.ts`,
  `auto-tick-wiring.test.ts`, `grammar-path-actions.test.ts`, privacy page texts.
- Postgres: `today-postgres.test.ts` (auto-tick rules), `item-tasks-postgres.test.ts` (the callback), `reset-postgres.test.ts`
  (a sign-in after a reset brings no old session back).
- E2E on the production build: `exam-flows.spec.ts` (new), and the specs for mail links, listening and mock exams changed.

## What can be learned

- A test that waits for `account-signed-in` after a link is no test where the browser was signed in before: the check
  passes before the action ends. Wait for the address to leave the page of the link.
- `kill` of `pnpm start` leaves `next-server` running; start it in its own process group.
- The sign-in after a reset needs no special session handling: Payload ends the sessions with the new password, and the
  next sign-in starts a new one.

## Known follow-ups

- What was finished before the plan began is ticked only where the plan's entry leads to that very task; the plan
  often picks a new one.
- Review, shadowing and the reading batch have no auto-tick: a session of them has no single "result saved" moment.
- The installed app's start page needs the manifest of slice 2; `/exam` is the page to give exam accounts.
- A mock exam's letter does not tick the plan (mock exams are not plan entries).
