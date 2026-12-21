# Issue 205 Implementation Log: a colour for each section of a study letter

## What was achieved

- **Six colours on the study letter page:** greeting and opening, point 1 to 4,
  closing and sign-off.
- **The task:** each of the four points has a numbered mark in its colour.
- **Point by point:** each block has a 4 px edge and a light tint, its "Point n"
  label and number buttons are in the colour, and so are the edges of the A2 and
  B1 versions (dashed for A2, solid for B1).
- **Full letter:** each paragraph has a thin edge in its section's colour.
- **Highlighted point:** now drawn with the theme's highlighter, with the bar and
  underline as before, so it stands out on every tint. The mark on the sentence
  being read (outline and underline) is unchanged.
- **Study modes:** Variants and Compare colour their blocks like the point view
  (the learner's own text stays plain), and the Write checklist keeps the points'
  colours. In Assemble each place has its colour; a sentence has none until it is
  put somewhere, then it takes that place's colour, right or wrong. Right and
  wrong are said by an icon and a word.
- All four themes, light and dark. No content, data or interface text changed; no
  migration.

## How it was implemented

- **Tokens** (`design-tokens.css`): `--color-study-1` … `-6` and `-soft`. Coded
  takes its area hues. Quiet takes muted earth, green and blue hues, Quiet · blue
  night teal to plum (also in light, where it otherwise shares Quiet's palette)
  and Native system colours.
- **One attribute** (`study/sections.ts`): `data-section="1…6"` sets
  `--study-color` and `--study-soft` for an element and all in it. The style sheet
  reads only these two.

## After review

- The task's numbers reach a screen reader again ("Point 1" in words, and the
  list keeps its role).
- All six sections head their block with a chip.
- Buttons and verdict pills on a tint have the card colour behind them and an
  edge; prints keep the filled numbers; forced colors keep the highlight and a
  pressed number visible.
- A linked phrase and a variant are inline text with the role of a button, so a
  comma no longer drops to the next line.
- There is no sentence id in the list of sentences to place.

## Tests added

- `features/design/study-colours.test.ts`: per theme and mode, contrast of the
  solids against page, card and tint (3:1), of the number on a filled mark (4.5:1),
  of text on the tints (4.5:1), and that the six are told apart from each other
  and (outside Coded) from success and danger.
- `letter-reader.test.tsx`: every point, block, sentence, label and comparison
  carries its section.
- `exam-study.spec.ts`: computed colours per section in two themes, both views,
  with a highlight. `exam-study-audio.spec.ts`: the reading mark, axe and 360 px
  overflow while reading with a highlight, in every theme and mode.
- `modes/modes.test.tsx` and `exam-study-modes.spec.ts`: the colours of each mode,
  and none on a sentence still to place.

## What can be learned

- A tint under text changes what has to be checked: muted text, icons and focus
  rings need their own contrast pairs against every tint.
- A distance in CIELAB as a test keeps six colours of one family from drifting
  into each other. It has to measure the tints too: solids that differ clearly can
  have tints that look the same, and the tint is what a block is seen by.

## Known follow-ups

- None.
