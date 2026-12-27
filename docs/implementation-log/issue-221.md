# Issue 221: pages fetched ahead write nothing

## What was achieved

- The frame still fetches its tabs and the exams' homes ahead of a tap, and rendering any of them writes nothing.
- What those renders wrote is stored once the page is on the learner's screen: the day's plan with its shown entries,
  ticks and minutes, the hand-in of attempts whose time ran out, and the day's progress snapshot.
- The page still shows the plan and the hand-ins as they will be stored.

## What a render wrote, and when it is written now

| Write | Pages whose render did it | Now |
| --- | --- | --- |
| Plan of the day (basis, shown entries), ticks, minutes practised | Today | When Today is on screen; also just before a tick or a short day, if not stored yet |
| Hand-in of overdue *Lesen* and *Hören* tasks | Today, Practise, Results | When a page named in this table is on screen; also, for an exam account, after a full load of any page and when the app comes to the front |
| End of overdue mock sections, hand-in of the letter, start of its grading | Practise, Results, Today (new design) | The same |
| Hand-in of an overdue test "Leben in Deutschland" | LiD overview | The same |
| Progress snapshot of the day (#40) | Today, the exam's Words, `/grammar` with the grammar path | When that page is on screen |

The site's home, the exams hub, `/words` and `/phrases` wrote nothing. A page that is never fetched ahead writes as
before, and so does every action.

## How

- **Overdue hand-ins are rehearsed.** `Rehearsal` keeps what would be written, for one request. A subclass of each
  attempt repository writes into it and reads through it, so the same services give the same marks and the same end
  times with and without storing. `handInOverdue` in `src/features/exam-area/overdue.ts` runs them for real or not.
- **Today is read-only.** `TodayService.today` returns what it shows and what of it is not stored (`toKeep`); `keep`
  stores it. Each write of a plan is made only if the stored value is still the one the page saw, so two tabs, a repeated
  request or an old page leave one plan.
- **The browser sends back the server's own words.** The plan travels sealed (HMAC with a key of its own, bound to the
  learner), so what is stored is what was shown, and nothing made up in the browser is.
- **One request per screen.** `<OnScreen />` sends to `/<locale>/on-screen` when the page is mounted and visible, when
  the app comes to the front and when the browser restores the page. The request leaves the router's cache alone. The
  progress snapshot, for which the whole learner state is read, is asked for once while a page stands, and again on a
  new day by the day snapshots are kept by (UTC, not the site's day).
- **What is shown is what is stored.** A page shown from the router's cache is rendered anew by `SeenPages`; that now
  waits until no page's request is open, also one asked for while it waited, three seconds at most in all. The request
  stores the plan first, then the hand-ins, then the snapshot, each also when one before it failed. When the plan stored
  is not the one sent (two tabs, a store slower than the wait, a page from before midnight), the answer says so and the
  page asks to be rendered anew, once.
- **Reading a learner's state no longer keeps a snapshot.** `readLearnerState` reads; `getLearnerState` reads and keeps.

## Tests added

- `fetched-ahead-pages.test.ts`, the guard: renders every page the frame fetches ahead, for each kind of account and
  both designs, on a real Postgres with something overdue, and fails on any `INSERT`, `UPDATE` or `DELETE`. It takes its
  list from the frame's own, so a new tab is covered without touching it.
- `on-screen-route-postgres.test.ts`: what each page asks for once shown is stored; repeated and twice at once; another
  learner's or a changed plan is not; visitors and other content types are refused.
- `overdue-postgres.test.ts`: a rehearsed hand-in shows what the stored one shows, and writes nothing.
- `today-postgres.test.ts`: midnight, two at once, an older page, a tick before the plan is stored.
- `on-screen.test.tsx`, and in `seen-pages.test.tsx` the order of render and request: two pages opened one after the
  other, a failed request and one slower than the wait.
- `tests/e2e/native-navigation.spec.ts`: at 360 px, "Leben in Deutschland" opened alone begins no plan; Today does.

## What can be learned

- A prefetch is a full render. Anything a render "just keeps up to date" happens without anybody looking, unless the
  render is read-only and the write waits for the screen.
- Overriding the writing methods of a repository is a small way to ask "what would this look like if it were stored",
  without a second copy of the rules.
- A plan that depends on the time cannot be worked out again when it is stored; it has to be sent back.

## Known follow-ups

- A day on which Today is never on screen has no plan, so nothing counts as minutes practised for the weekly email.
  Tasks finished before the plan begins are ticked when it does.
