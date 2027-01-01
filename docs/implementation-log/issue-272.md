# Issues 272 and 273: how common a word is, and notes on fixed prepositions

Two small changes to the word page, built together. Both show data the import already stored; no migration and no
import change.

## What was achieved

- **How common a word is (#272).** "At a glance" has two rows, "In speech (film and TV)" and "In writing (news)", each
  with one of four levels (Very common, Common, Less common, Rare) and a bar of four steps.
- **Notes on fixed prepositions (#273).** The five notes that quote a pattern from Wiktionary show it under the
  preposition (*im Einklang mit etwas*). The other 27 are remarks about the source and stay for editors only.

## Decisions

- **Levels instead of figures**: "3.85 per million" tells a learner little. The level is written out and the bar is
  decoration, hidden from screen readers, so nothing depends on seeing it or its colour.
- **The steps are powers of ten**, in uses per million words: from 100 very common, from 10 common, from 1 less
  common, below that rare. Of 15,033 words, in speech 729 / 3,138 / 10,494 / 672, in writing 870 / 3,907 / 6,306 /
  3,950.
- **The rank in written German is not shown.** The card already has a rank, and a second one would compete with it.
- **"More common in speech / in writing" (#227) stays**: it says that the difference is large, which two levels alone
  do not.
- **The pattern is read from the note when the page is made**, not stored again: five notes do not need a field.

## Tests added

- `commonness.test.ts`, `word-frequency-facts.test.tsx`, `service.test.ts`, `relations-view-model.test.ts`,
  `word-relations-sections.test.tsx`; E2E in `word-register-flag.spec.ts`: both rows, Bangla, 360 px, and no source
  remark on *gut*.
