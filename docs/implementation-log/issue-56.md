# Issue 56 Implementation Log: placement test for the starting batch

## What was achieved

- **"Not sure? Take a short test"** beside the batch field of onboarding and settings. It shows a German word and four
  English meanings, at most 30 times, and suggests a starting batch (to a visitor, a current batch).
- **The learner decides.** The result says how many words come before the batch and, to a learner, that saving counts
  them as known and a lower batch later does not undo it. Accepting fills in the field and nothing else.
- **It can be stopped any time**, with a suggestion from the answers so far. Closing the dialog changes nothing, and
  opening it again goes on where it was.
- **Nothing is stored**: no answers, no vocabulary entries, no review cards, no new table.
- English and Bangla, by keyboard, and on a phone.

## How it was implemented

- `src/features/placement-test/`, described under "Placement test" in `docs/architecture.md`. No migration.
- **A dialog rather than a page**: the form behind it keeps its entries by itself.
- **Plain halving was not enough.** A learner who guesses passes a group of five unknown words once in 64 times, and
  with halving that one group decides: 1.7 % of guessing learners landed over ten batches too high, up to 83. The
  test now keeps a weight per batch, so that a lucky group is asked about again.
- **A group ends when it is decided**: after the fourth right or the second wrong answer. This pays for the extra
  groups.
- **A wrong option never shares a meaning** with the right one or another option, in any of their English meanings. A
  meaning inside a longer one counts too ("finish", "finish work"), and so does each alternative of a meaning that holds
  several ("government/administration", "state/government"). Checked on every pair of words of one part of speech within
  300 places of each other in the Wörter database: none with an alternative in common gets through.
- **Wrong options are always of the same part of speech.** *nicht* is one of three particles, so with options of other
  kinds the grammar gave it away. The test asks another word of the batch instead. Options of other kinds remain for a
  tiny word list, where no word left in the batch has three of its own kind. On the full import that cannot happen:
  only *nicht*, *nein* and *allzu* of 13,306 words lack them, every batch the test asks about has at least 77 words that
  have them, and a test has at most 30 questions.
- **Words written alike** (*sein*: be, his) look the same to the learner. A question takes the meanings of all of them
  into account, and the test does not ask both if it can help it.
- **Words spelt like their meaning are not asked** (*das Hotel*): about 1,200 of 15,000, which everybody gets right.

- **The batch field after a save.** React resets a form after its action, and the list went back to the batch the page
  had loaded with, so that a second save would have stored that one. This also happened with a batch chosen by hand.
  The field now starts anew from the saved batch.
- **Speed**: on the full import (15,033 words) one step took 39 ms at the median and 49 ms at most on a quiet machine, 49 ms and
  93 ms on a busy one (486 steps each). It reads
  the words around the question only; nothing is cached.

## Accuracy, simulated on 151 batches

N is the last batch the learner knows, and N+1 the ideal suggestion.

| Learner | Runs | Over 3 too high | Over 10 too high | Over 3 too low | Questions, mean (max) |
| --- | --- | --- | --- | --- | --- |
| Knows exactly 1 to N, else "I don't know" | 152 | 0 | 0 | 0 (at most 2) | 21 (30) |
| Guesses instead | 30,400 | 0.51 % | 0.13 % | 1.35 % | 24 (30) |
| Guesses, and gets 7 % of known words wrong | 30,400 | 0.61 % | 0.15 % | 7.70 % | 25 (30) |

The worst guessing run of 30,400 landed 67 batches too high. 2.5 % landed above N+1 at all.

## Tests added

- `placement-test.test.ts`: the simulated learners over all 151 batches, stopping early, a short word list, answers the
  test could not have led to.
- `placement-question.test.ts`: shared meanings, the four options, the place of the right one.
- `service.test.ts`: the whole test on words in memory, where wrong options come from, untrusted input.
- `actions.test.ts`: a failure is logged by its kind only.
- `repository-postgres.test.ts` (real Postgres): which words it may ask.
- `placement-test-field.test.tsx`: the dialog in the form, focus, failed requests, Bangla.
- `tests/e2e/placement-test.spec.ts`: from sign-up to a saved starting batch and a visitor on a phone, both in
  English and Bangla; the test by keyboard; stopping at once.

## What can be learned

- **Simulate the learner who does not play along.** The learner of the acceptance criteria passed with plain halving;
  only the guessing one showed its weakness.
- **A condition in `FILTER (WHERE …)` runs row by row.** The same `EXISTS` conditions in the `WHERE` of a subquery
  become joins: 20 ms instead of 70 ms for half the word list.
- **Repeat a test that draws words at random.** *sein* ("his") came up only in the second of three rounds.

## Known follow-ups

- The options are English in both languages until Bangla meanings exist (#43).
- A Wörter import that adds batches while somebody takes the test makes it start anew.
- A learner whose knowledge thins out slowly gets a batch well below the middle of what they know. That is meant: it
  rounds down, because known words are not undone.

## Verification

On main with #122 merged and a fresh database: lint without errors, 5,060 unit tests, build, seed, and 349 e2e tests
against the production build with one worker, none needing a retry. Earlier full runs on the busy machine each lost one test of
another feature: `pattern-cards.spec.ts` (#94) reads a response body the browser may already have dropped, and
`collocation-cards.spec.ts` and `grammar-path.spec.ts` went over their 30 seconds.
