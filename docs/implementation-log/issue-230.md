# Issue 230 Implementation Log: weak collocations for words that have no others

Word page. No migration, no import or seed change.

## What was achieved

- A word whose collocations are all weak shows at most three of them: those with an association score of 20 or more, in
  the stored order, under a line saying that the evidence for them is weak (English and Bangla, no figures).
- A word with none over the bar shows no section, and a word with a normal collocation is unchanged.
- On the Wörter snapshot, 809 of the 1,070 words with only weak collocations now show some (951 rows).

## How it was implemented

- The rule is `shownCollocations` in `relations-view-model.ts`, with both numbers named there. The view model says
  `collocationsLessCertain`, and `WordCollocations` shows the line.
- "Hide vulgar and offensive words" removes a chosen row as it does a normal one; no other row takes its place.
- A row without an example is not shown, so it takes none of the three places.
- Review cards read collocations with their own queries, which keep leaving weak ones out.
- The admin description of `weak` says what is now shown.

## Tests added

- `relations-view-model.test.ts`: the bar, the three, the stored order, a normal collocation beside weak ones, hiding.
- `word-relations-sections.test.tsx`: the line, in English and Bangla.
- `collocation-pairs-postgres.test.ts`: an all-weak word with a high score makes no review pair.

## What can be learned

- The measured figures are written only by the Wörter import, so a browser test cannot make such a word, and the seed
  fixture's one all-weak word is under the bar. The rule is tested at the view model and the component.

## Known follow-ups

- None.
