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
- All four themes, light and dark. No content, data or interface text changed; no
  migration.

## How it was implemented

- **Tokens** (`design-tokens.css`): `--color-study-1` … `-6` and `-soft`. Coded
  takes its area hues. Quiet takes a green-teal family, Quiet · blue night a blue
  family (also in light, where it otherwise shares Quiet's palette) and Native
  system colours.
- **One attribute** (`study/sections.ts`): `data-section="1…6"` sets
  `--study-color` and `--study-soft` for an element and all in it. The style sheet
  reads only these two.
- The study modes (#196) are not coloured yet; they were not merged when this was
  built. They need `data-section` on their places and the same two properties.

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

## What can be learned

- A tint under text changes what has to be checked: muted text, icons and focus
  rings need their own contrast pairs against every tint.
- A distance in CIELAB as a test keeps six colours of one family from drifting
  into each other.

## Known follow-ups

- Colour the study modes (#196).
