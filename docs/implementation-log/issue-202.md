# Issue 202 Implementation Log: a small letter after the greeting

## What was achieved

- The study letter generator writes *ich schreibe Ihnen …* after a greeting that ends with a comma, and asks again for a
  letter that goes on with a capitalised non-noun.

## How it was implemented

- The rule and one example are in the letter step's instructions; `STUDY_VERSION` is 3.
- `structureProblems` (`src/lib/exam-study/check.ts`) checks the first word of the first opening sentence against a list of
  non-nouns, and the options of a variant that starts there. A letter that is still wrong on the second try is not written,
  as for every other rule.
- Phrase and variant texts at that place are not rewritten: one copied with the capital no longer stands in the sentence,
  which the existing checks find.

## What raising the version does to letters already made

- The import does not read `study-report.json`, so no letter is blocked and none has to be graded again.
- The next `exam:study:verify` with `--only` marks the entries of the other letters `STALE` in the report, as after every
  change of the instructions. A full run grades every letter anyway, as before.
- The new check runs on letters that are generated or rewritten, not on stored ones.

## Tests added

- `check.test.ts`: capital and small letter, words that keep their capital, variants and phrases at the start.
- `generate.test.ts`: the letter is asked for again with the problem.

## Known follow-ups

- The list is of words, not grammar: a capitalised non-noun that is not on it passes.
