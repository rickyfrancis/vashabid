# Issue 184 Implementation Log: polish and accessibility sweep (frame, account flows, exam home)

## What was achieved

- **Loading and error states** have the frame's look inside the frame; without it they are as before.
- **Home** points to the review when nothing is due (new words arrive there), and sends a session that ended while the
  page was built to the sign-in.
- **Frame**: an exam account's sidebar names each place once; the sheet's sign-out leads to the sign-out page; a
  dialog no longer shifts the page where scrollbars take room (the room is kept only there, and only while it is open); `/admin-design` builds no frame shell.
- **Forms**: an error summary, and a dead link that takes a form's place, are said once; the summary shows its ring
  after a mouse submit too.
- **Exam home**: new minutes per day are in the week bar at once; the ring and week chart follow a tick at once.
- **Motion**: with reduced motion nothing animates, the dialog backdrop included.
- An index on review logs (learner, time of review).

## How

- `FramedLoading` chooses between the frame's skeleton and what the route had.
- `PlanStateScope` holds Today's optimistic ticks; rows, ring and week chart read the same entries.
- `TodayService.saveProfile` keeps today's ticked minutes anew, as a tick does.
- `FrameShell` is a client component, so that a page that drops it gets only a reference to it; its `user` therefore
  goes to the browser and is narrowed in the layout.
- Danger buttons of today's pages shown inside the frame take the palette's colour for words on red: in dark modes
  they were white on light red.

- The example learner's letters and spoken answers are removed before their tasks: the clean-up, once checked, showed
  that the tasks had been staying behind.

## Tests added

- Migration: up, down and up again for the index, with reviews in the log.
- Unit: every route's loading state in and out of the frame, the error page, the plan following a tick, the parity of
  old and new pages (figures taken from both sides, every readiness area, Practise), dialogs and the scroll lock, the
  e2e data helper's database and clean-up.
- Postgres: kept minutes after new minutes per day, `settings()` against `today()`, the review log index.
- `tests/e2e/sweep.spec.ts`: axe on the frame, account flows and exam home in English and Bangla, with overflow, focus
  order and visible focus; reduced motion, the scrollbar, the focus ring, a walk with every area off, and a picture of
  loading, empty, error and offline per theme. The matrix, kept small enough to run with every gate: 4 themes ×
  light/dark at 440 and 1536 px; Coded light and dark at 360 and 2048 px, where only the layout differs. The spec puts
  the design switches back as it found them and removes its accounts.

## What can be learned

- A hook exported by a client module, called from a component without `'use client'`, passes every jsdom test and
  fails only in the real app: the server can render client components, not call their functions.
- The design system hides focus rings that came without a keyboard; a ring wanted after a script moved the focus
  needs a stronger selector.
- `*` does not reach `::backdrop`: a global reduced-motion rule misses it.
- React holds back an error thrown during a transition until the transition's action is over.
- next-intl catches formatting errors, so a broken `Intl` does not reach the error boundary.
- axe's rules that a theme can change are contrast, link distinction and target size; the sweep runs all rules once
  per page load and those three for the other looks.

- `scrollbar-gutter: stable` reserves room in headless Chromium although its scrollbars are hidden, which narrows
  every page under test; the scroll lock sets it from the measured scrollbar instead.

## Known follow-ups

- The offline page and the offline banner have one look of their own, not the four themes.
