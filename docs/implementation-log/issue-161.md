# Issue 161 Implementation Log: readiness per area, an adapting plan, the weekly email and the exam day page

## What was achieved

- **Readiness per area on Results** (`/en/exam/results`): Hören, Lesen, Schreiben,
  Sprechen, and LiD where the learner takes it, each on its own card against the
  lines of the official points: the latest level, the points (Hören and Lesen in
  percent), the gap to B1, the change since last week, a chart of the points over
  time with the A2 and B1 lines, and every result in a table. Never one number for
  all areas.
- **Only first attempts count**: a practice task done again, a mock exam form taken
  again, a letter's second version or a later round, a practice exam on paper with
  the same name again. Repeats are shown, marked "Repeat, not counted". A person's
  points for a letter (#157) count in place of the AI's.
- **"Not enough data yet"**, with the rule stated on the card, until an area has
  20 items (Hören, Lesen), 2 graded letters, 3 graded spoken parts or 1 LiD test.
- **Mistakes that come back**: grammar topics of letter corrections and of wrong
  items, mistake cards, and criteria judged below B1 in letters and spoken parts,
  each at least twice in the last eight weeks; linked to the grammar topic or to
  the reviews.
- **The plan adapts**: the time over the least of each entry goes first to the
  areas with the largest gap to B1, and an area at B1 keeps only its least. With
  no readiness yet, the plan is as before.
- **A mock exam is suggested on Today**: once a week in the last six weeks, once a
  fortnight from twelve weeks, never in the last two days, and never twice in a
  day; "Skip this time" puts it off to the next turn.
- **The weekly email**, off by default, switched on in the exam settings (only
  where the site sends email): the minutes practised, what was done, readiness per
  area with its change, the next suggested mock exam and a link to the exam area.
  No answers, letters or transcripts. At most once a week per account, also over a
  restart and with several servers; its link stops it without signing in.
- **The exam day page** (`/en/exam/day`, linked from Today): what to bring, the
  order of the day with the times of each part, the rules in the room, what is
  allowed, and up to ten of the learner's own phrase cards to read before,
  chosen by the learner. Printable without the site's header and navigation.
- Everything only for accounts with the `exam` feature, in English and Bangla,
  German exam terms beside each area. The privacy policy names the weekly email
  and the new stored data; the account download holds it and deletion removes it.

## How it was implemented

- **Readiness** (`src/features/exam-area/readiness/`): `readiness.ts` is pure: it
  takes evidence (area, day, first or not, kind, points and maximum) and returns
  one view per area. `evidence-repository.ts` reads it from `exam_attempts`,
  `exam_submissions` and `exam_speaking_answers` with raw SQL; `service.ts` puts
  both together for the Results page and for the plan.
- **Plan weighting** (`plan.ts`): the day's basis gains `gaps` (the gap to B1 as a
  share of the B1 line, per plan kind). The first pass that gives each entry its
  least is unchanged; the hand-out of the rest is ordered by gap and an entry's
  most grows with its gap. The gaps are taken once at the day's start and kept in
  the basis, so the plan does not shift during the day.
- **Mock rhythm** (`mock-rhythm.ts`) is pure; Today reads the last mock day and the
  skipped day from the exam profile.
- **Weekly email** (`weekly/`): `summary.ts` writes the text from counts;
  `weekly-emails.ts` finds the due accounts and claims the week with one
  `UPDATE … WHERE weekly_email_week IS DISTINCT FROM … RETURNING` before sending,
  so a second server or a restart finds it taken. It counts against the account
  emails' limits. `instrumentation.ts` runs it every hour. The link's token is an
  HMAC of the account with `PAYLOAD_SECRET`; the stop page changes nothing when it
  is opened (mail programs open links) and stops the email with its button. It is
  open on a site for members only and holds its token like the other link pages.
  The page and its action live in `src/features/weekly-email/`, outside the exam
  area, where every action must ask for the feature.
- **Exam profile** (`collections/ExamProfiles.ts`): `weeklyEmail`,
  `weeklyEmailWeek`, `practised` (minutes of ticked entries per day, the last 14
  days), `mockSkipped` and `dayPhrases`.
- **Exam day** (`day/`): the page's facts are messages; the phrases come from the
  learner's phrase cards.
- **Migration**: one, generated last after merging main.

## Decisions

- **Hören and Lesen in percent** of the items, with the official Hören/Lesen lines
  as percentages (A2 from 45 %, B1 from 74 %). A practice exam on paper has only
  their sum, so it counts for Schreiben and Sprechen only.
- **Points are rounded down** to the area's step: readiness never says more than
  there is.
- **The LiD area** shows once a LiD date is set or a LiD test exists; its line is
  the pass line.
- **Answers that were too short** are not counted, as their grade says nothing.
- **The minutes practised** are the minutes of the plan's ticked entries.
- **The exam day facts** are general and say that the invitation and the examiners
  decide.

## Tests added or updated

- Unit: `readiness.test.ts` (9), `mistakes.test.ts` (3), `plan.test.ts` (5 new),
  `mock-rhythm.test.ts` (5), `summary.test.ts` (4).
- Components: `readiness-section.test.tsx` (7), `today-page-content.test.tsx` (6
  new), `exam-day-content.test.tsx` (6), `stop-page-content.test.tsx` (3), the
  privacy policy (2 new), the members-only list.
- Postgres: `readiness-postgres.test.ts` (8, first attempts), `today-postgres.test.ts`
  (4 new), `phrases-postgres.test.ts` (2), `weekly-emails-postgres.test.ts` (7, the
  once-a-week rule, a restart, three senders at once, no settings, the stop link),
  the account download.
- E2E `exam-readiness.spec.ts` (3, at 360 px); `private-hosts`,
  `private-installation` and `security-headers` know the new pages, and the stop
  action is among the actions an open page may run.

## Verification

See the report of this slice for the counts of the final run.

## What can be learned

- A page that streams sends 200 before it knows it is not found: test what the
  page shows, as the other exam specs do.
- A region's name must not begin like a form field's label on the same page, or
  `getByLabel` finds both.
- A public page needs its place in four lists: the members-only pages, the token
  pages of `proxy.ts`, and in `private-installation.spec.ts` the open pages and
  the actions they may run. The unit test of the members-only list finds only the
  first.

## Known follow-ups

- A native speaker's check of the new Bangla texts.
- The exam day facts could be checked against the newest official handbook
  before each exam season.
