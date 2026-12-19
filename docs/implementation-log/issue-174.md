# Issue 174 Implementation Log: exam Today, Practise, Progress and settings in the new design

## What was achieved

- The three home screens of the exam area exist in the new design (spec #167, slice 6) and show where the `exam`
  preview switch is on (admins always, learners once the area is switched on). With it off, the pages are today's,
  untouched: the page asks `newDesign('exam', user)` and returns the old component otherwise.
- **Today**: count-down and minutes cards (the status column from 1280 px), **Continue** on top where a task is
  unfinished, readiness per area as meters with the exam's lines as marks ("not enough data yet" shows no bar),
  today's plan (what is left, then "Done today"), the mock exam suggestion, the week chart.
- **Practise**: filter chips by area, each part as a row with "x of y done" that leads to the next task never done,
  unfinished attempts on top, the mock exam, dictation, the official practice exams and the voice samples.
- **Progress**: readiness over time per area (the same results as the Results page, with a table), the week chart,
  mock exams and practice exams on paper, right at first try, the letters' points.
- **Settings** is a sheet over any of the three: the four theme cards (the foundation's picker), mode, German text size,
  a stepper for the minutes a day, the exam date, the weekly email, and the way to the account.

## How

- New code lives in `src/features/exam-area/design/`; the old components stay as they are. `screens.server.tsx` asks
  the same services as the old pages, so each number is the old page's number (the e2e spec compares the plan).
- `AppFrame` is a minimal stand-in in `src/components/frame/app-frame.tsx` with the signature that lane u4 owns.
- The styles are `src/styles/exam-design.css`: semantic and component tokens only; area colours through the
  foundation's `ds-a-*` classes, so Quiet draws every area in its accent and Native/Coded follow their flags.
- Settings keeps "usual minutes" as empty until the stepper is touched, so saving the date never turns the default
  into a number the learner never chose.

## Tests added

- `continue-card.test.ts`, `week.test.ts`, `today-screen.test.tsx`, `practise-screen.test.tsx`,
  `progress-screen.test.tsx` (React Testing Library, English and Bangla).
- `tests/e2e/exam-design.spec.ts`: off → today's pages; on → same plan and minutes, a tick by hand, the settings
  sheet; axe in 4 themes × light/dark at 440, 1536 and 2048 px (and the sheet); layout shift; no overflow at 360 px
  in English and Bangla; one picture per theme.

## What can be learned

- A readiness meter shows the newest first attempts that reach the rule's 20 items, not an average of everything:
  18 of 25 shows 72 %, which is what the Results page says too.
- The old plan's link text carries the cards line, so a link's accessible name is title plus description.

## Known follow-ups

- Papers on paper keep the old cards (correct, delete) inside the new Progress page; restyling is for the sweep (#9).
- Speaking progress (latest points per criterion, speed) is only on the old Results page.
- Continue shows the part and leads to the attempt; it has no "3 of 5 answered" yet because an open attempt's count of
  answers is not in the overview.
- `AppFrame` here is a stub: lane u4's frame replaces it at merge.
