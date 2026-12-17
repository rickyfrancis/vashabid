# Issue 136 Implementation Log: the exam area, with a plan for the day, speaking for two and practice exam points

## What was achieved

- **Accounts with the exam feature have an area of their own**: Today, Practise, Words and Results, with a navigation at
  the thumb on a phone. Signing in leads there unless the learner switched that off or was on the way to another page.
  Everybody else finds no page and no link.
- **Today** counts the days until the exam and suggests a plan from what there is to do now: reviews, the next grammar
  topic, a speaking task, sentences to repeat and to read, within the minutes of the day. A short day halves them.
  Entries are ticked off; what is left over does not wait for the next day.
- **Two people practise *Sprechen* Teil 1 to 3 on one phone.** One speaks, the other is the examiner or the partner; each
  step shows what to say or do, with a clock. Possible answers appear only on request.
- **Points of a practice exam on paper become levels**, the overall result and the shortest way to B1. They can be corrected and
  deleted. A part that was not done stays empty.
- **Practise leads to the voice samples** (#133) and to the makers' official practice exams.
- **Download, deletion and privacy policy** cover the new data.

## How it was implemented

See "Exam area" in `docs/architecture.md` and "Exam practice" in the glossary. In short:

- `src/features/exam-area`, with `speaking/` and `results/`; the pages are in `app/(frontend)/[locale]/exam`.
- **Rules are pure functions**: the plan (`plan.ts`), a speaking run with its clock (`speaking/run.ts`), typed points
  (`results/paper.ts`). Time is always a parameter.
- **The scoring stays in one place.** What is missing for B1 is found by asking #132's scoring about every way up, and
  taking the shortest, measured by each area's maximum.
- **Two collections**: `exam-profiles` and `exam-attempts`. Today's plan is kept in the profile, so there are no old plans to pile up.

## Tests added

- `access.test.ts` finds every page, route and action of the area in the files and calls each one as a visitor and as an admin
  without the feature.
- `plan`, `days`, `next-topic`, `today-cards`, `profile-input`, `run`, `order`, `turn`, `paper`: the rules, with fixed days and times.
- `today-postgres`, `today-source-postgres`, `speaking-postgres`, `results-postgres` (real Postgres): one profile with two requests at once, a new day,
  where the plan comes from, finished tasks, points; nobody reads or changes another account's.
- `speaking-screen`, `today-page-content`, `results-page-content`, `practise-page-content`, `exam-header`: what is seen,
  in both languages, also with no exam tasks and with a lost connection.
- `migration-issue-136.test.ts`: up, down and up again.
- `tests/e2e/exam-area.spec.ts` at 360 px: sign in, speaking for two in all three parts, the exam date, the plan, points,
  the way to the voice samples with a microphone, switched off, and an account without the feature. `private-installation.spec.ts`: from an invitation to the exam area.

## What can be learned

- **A look at 360 px in Bangla found what English hid**: the controls of a speaking run stuck out to the side. The e2e test
  now goes through a run in Bangla too.
- **`cn` joins classes and does not merge them.** `px-3` on a large button loses to the size's own `px-6`.
- **A number field sends nothing when what was typed is no number**, which would count as "left empty". The fields are text
  with a numeric keyboard, and the server says what is wrong. They take a comma for half points too.
- **Invited people never sign in without the first questions.** The landing after signing in was tested, the one after
  those questions was not, and that is the way everybody with a new account comes. An e2e test from the link on shows it.
- **"Today" needs its end, not only its beginning.** Cards that were due "now" made an empty plan for the whole day just
  after midnight. They are counted until the day ends, and the entry says from when there are some.
- **A plan that is computed again has to know what it has shown.** A pure rule with new input gives a new plan, and an
  entry somebody was working on made room for one that had just arrived.
- **A new step on the same page is not seen by itself.** The focus and the place on the page have to be moved, at once: the
  site's smooth scrolling stopped half-way when the page changed under it. Once is not enough: while one step is swapped
  for the next, the page seems to stand at its top, and a frame later it is back where it was. On a busy machine one step
  in nine ended out of view.
- **A page under a loading state answers 200** even when it ends in "not found", so a browser test has to look at the page.

## Known follow-ups

- The example bundle has one speaking task for practice (Teil 2). Teil 1 and 3 need a real bundle.
- A grammar topic without exercises is in the plan only for learners who have the grammar path on, because only they can
  mark it as done.
- Finishing a speaking task does not tick it off on Today; the learner does that.
- The minutes per speaking part are ours: the official description only gives about 16 minutes for the whole of *Sprechen*.
- `exam-attempts` can take attempts made on the screen (#51) as a third kind.
