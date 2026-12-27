# Issue #226: the learner's review status on the word page

## What was achieved

For a word in the learner's vocabulary the word page now says, under "In your vocabulary", that it is waiting to be
learnt, or its learning stage (learning or learnt) and when it comes up next: due now, today, tomorrow or a date. In
English and Bangla. A known word, a word not in the vocabulary and a visitor see what they saw before.

## How

- `ReviewStatePort.findByWord` reads one word's review cards in one statement: the lowest stability and the earliest
  due date over the word card types (meaning, gender and plural, principal parts), for the session's learner only.
  `entryOf`, which the vocabulary status uses, reads through it too instead of every word's review state.
- A session makes the cards of all of its new words as it starts, so a card alone does not mean the word was taken up:
  it is waiting to be learnt until one of its cards has been answered (`reps` above 0).
- `VocabularyControls` shows the newer of the last save and the status the server sends, so a page brought up to date
  in place (`native-navigation`) cannot offer "Add" under a review status.
- `LearningEngine.reviewStatusOf` uses the existing `learningStageOf` and `comesUp`. A word that never comes up
  (hidden from the learner, retired or unpublished) keeps its stage and has no date; with no review card it says
  nothing, as it is not waiting for anything.
- `VocabularyService.reviewStatusOf` turns the due date into words on the server, by days of the site's time zone.
- `WordReviewStatus` is a component of its own beside `VocabularyControls`.
- The add action revalidates the word page, so the status is right without a reload.

## Tests added

- `review-status.test.ts`: engine and service, two learners, the day boundaries.
- `review-status-postgres.test.ts`: the read.
- `word-review-status.test.tsx`: the component, English and Bangla.
- `vocabulary-actions.test.ts`: the revalidation.
- `vocabulary-controls.test.tsx`: a newer status from the server replaces the older one.
- `tests/e2e/word-review-status.spec.ts`: visitor; added, reviewed, due now and known; Back after a review; 360 px and
  axe on the section in light and dark.

## What can be learned

A word page seen before a review is not shown stale afterwards: an answer is a write to the server, on which
`native-navigation` forgets every page the router holds. The word page needs no special cache setting.

A card's existence is not an answer: the review makes cards ahead of the learner.

## Known follow-ups

- "Due now" is worked out when the page is rendered; a page left open does not change by the clock.
