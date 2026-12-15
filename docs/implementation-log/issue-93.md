# Issue 93 Implementation Log: form cards (the irregular present, typed)

## What was achieved

- **A third review card option, off by default**: *Form cards* on the
  learning options page for a signed-in learner, described in English and
  Bangla, with its own daily limit (5 unless chosen, 1–50), enabled only
  while the option is on. With it off, review is unchanged: no existing test
  file was changed.
- **Form cards.** A verb Wörter gives a present change (*fahren → du fährst,
  er fährt*) gets one form card once it has come into review. The card shows
  the infinitive and its English and asks for the *du* and the *er/sie/es*
  form, typed. Any form Wörter lists is right (*wächst* or *wachst*); a
  missing umlaut, like an empty field, is wrong.
- **The server decides.** A wrong form records the card as again and shows
  the right forms, the wrong one marked; both right, the learner rates it
  hard, good or easy. The right forms never reach the browser before the
  answer.
- **ä ö ü ß** are buttons under each field: they write at the cursor and
  leave the focus in the field. The whole card works from the keyboard.
- **Daily slots.** New form and collocation cards together take at most half
  of the daily new-word limit, each kind within its own limit; with both on
  they take turns.

## How it was implemented

- **Option** (`learning-options/review-card-options.ts`): profile fields
  `formCards` and `dailyNewFormCardLimit`, read by `profileFormCardOptions`
  and saved from `formCardOptionsFromForm`; the two daily limits share one
  field component.
- **Card type** `present-forms`, in `formCardTypes`; `wordCardTypes` is the
  card set every word gets. Card sets, the learning stage and
  `completeCardSets` read only `wordCardTypes`.
- **Forms** (`form-cards.ts`, `form-cards-repository.ts`): one query for the
  verbs with a present change among the words in review; `formAlternatives`
  splits a cell into every form it lists; `gradeForms` uses the grammar
  exercises' `gradeBlanks`.
- **Slots** (`daily-share.ts`): `shareSlots` gives the next slot to the kind
  with fewer cards made today.
- **Answering** (`ReviewEngine.check`, `answer`; `ReviewService.check`; the
  `checkFormCard` action): a wrong answer is recorded inside the check, a
  right one when it is rated, from the typed forms graded again.
- **Screen** (`form-card.tsx`): prompt, fields with their letters, checked
  answer; `review-screen.tsx` has the states and keys.
- **Migration** `issue_93_form_cards`: the enum value, the two profile
  columns, the partial unique index `review_cards_form_card_unique`.

The design is in `docs/architecture.md`, "Form cards (#93)".

## Decisions

- **The options type has the form card fields as optional** (absent is off
  with the default limit), so every existing test of the review card options
  holds as it is.
- **Turns last beyond the day.** Alternating only within a day would give the
  one slot of a learner with two new words a day always to collocation
  cards. A tie therefore goes to collocation cards unless they got more than
  form cards on the last earlier day either was made. Someone with
  collocation cards from earlier days gets a form card first on the first day
  with both on; a new learner a collocation card first.
- **Form cards are made when a session starts**, for verbs introduced in
  earlier sessions, before today's new words take the slots. A verb
  introduced today gets its form card at the next session.
- **Switching off refunds nothing**: form cards made today count toward the
  shared half even while the option is off.
- **A form card comes up only while its verb still has a present change**
  and both forms. A later import that takes them away leaves the card and its
  schedule stored.
- **A right answer can't be recorded as again**, and a wrong one as nothing
  else. A second submit of an answered card returns no forms.
- **A form card never moves to a successor**: Wörter's successors are another
  part of speech, so none is a verb's verb. It stays with the retired verb,
  out of review, like any card type the successor can't have.
- **"kommst/kömmst hierher"** (*hierherkommen*) is spelt out to both whole
  forms; every other list in Wörter is separated by " / ".
- **Space and Enter after a wrong answer.** Space goes on; Enter too while
  the answer has the focus, but not a held Enter (the one that submitted) and
  not on the word page link.
- **The index predicate names the older card types** (`NOT IN (…)`): Postgres
  can't use an enum value in the migration that adds it.
- **The down migration** is written by hand: form cards go with their log
  entries, and the two older partial indexes are dropped before the enum is
  narrowed and made again after.

## Tests added

| File | What it proves |
| --- | --- |
| `learning-options/form-card-options.test.ts` | defaults, limits, reading and saving |
| `learning-options/form-card-options-form.test.tsx` | the option and its limit on the page, English and Bangla |
| `learning/form-cards.test.ts` | which verbs get a card, once, in order; off, known, retired, hidden; the learning stage |
| `learning/form-cards-daily-share.test.ts` | the shared half, both limits, the turns, no refund |
| `learning/form-card-answers.test.ts` | grading, again once, refused ratings, stale answers, the log |
| `learning/form-cards-postgres.test.ts` | the queries and the unique index on real Postgres; retired verbs; deletion with the learner |
| `learning/form-card-view.test.ts` | the card sent to the browser has no forms |
| `learning/form-card.test.tsx` | fields, letters, verdict, ratings, keyboard, failures |
| `lib/payload/migration-issue-93.test.ts` | every migration up, this one down and up again, on real Postgres |
| `tests/e2e/form-cards.spec.ts` | the whole path: on, one wrong, one right, log, streak, off and on |

No existing test was changed.

## Verification

- **Merged `origin/main`** twice (#96 and the production image; then #102,
  Next.js 16.5.1 and Payload 3.96.0); types and import map regenerated, the
  migration made again after main's latest, identical each time.
- **On a recreated database, with the new versions**: `pnpm exec tsc
  --noEmit` and `pnpm lint` clean; **unit 320 files / 2,793 tests passed**
  (`--maxWorkers=4`); `pnpm build` and `pnpm seed` passed; e2e against
  `pnpm start`, one worker: **262 passed**. The e2e run before it had 261
  passed and 1 failed: `exercise-player.spec.ts:58` (a mouse drag had no
  effect; not touched by #93); it passed 6 of 6 on repeat.
- **Review round 1** (Codex: no findings): merged `origin/main` with #54
  (recording credits); the migration made again after its, identical. On a
  fresh database made by `pnpm migrate` (38 migrations; schema push off for
  build, seed and e2e): `tsc` and lint clean; **unit 323 files / 2,829 tests
  passed** (`--maxWorkers=4`); build and seed passed; e2e against `pnpm
  start`, one worker: **263 passed**.
- **Earlier unit runs on the busy machine** (load average up to 24, other
  work running) had failures, every one a timeout: 5 s tests and 10 s cleanup
  hooks, most often `review-cards-postgres.test.ts` (dropping its database)
  and `load-examples.test.ts` (as in #88). Both pass on their own. The new
  Postgres tests allow 60 s for dropping theirs.
- **Migration** on real Postgres: every migration up, this one down with a
  word, a collocation and a form card and their log entries (only the form
  card and its entry go, the other unique indexes work again), then up.
- **Timing on the full snapshot** (15,033 words, 133,417 examples), a learner
  with 200 words in review (272 cards, 136 due), before #102, the machine busy; two
  alternating rounds, medians (15 page loads, 7 starts each):

  | | review page | Start review, to the first card |
  | --- | --- | --- |
  | form cards off | 365 / 447 ms | 1,360 / 1,912 ms |
  | form cards on | 402 / 463 ms | 1,897 / 1,922 ms |

  The difference on the page (16–37 ms) is smaller than that between the
  rounds (61–82 ms). With the option on, a session made 5 form cards and 15
  new words instead of 20 new words.
- **Looked at** in the browser: the option, the question, a wrong answer, and
  in Bangla at 360 px the question and a right answer (no sideways scrolling).

## What can be learned

- **Run a generated `down` on a real database.** Drizzle's failed on the
  first statement: partial indexes whose predicate names an enum block a
  change of the column's type.
- **Focus a field in a layout effect.** In a passive effect it came after the
  card was on the screen and, on a busy machine, took the focus back from
  where it had gone.

## Known follow-ups

- The *principal parts* card of the same verb can come up in the same session
  and shows the *er/sie/es* form, as before; so can an example sentence.
  Keeping the two apart on one day is not part of this issue.
