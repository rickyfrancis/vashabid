/**
 * The six sections of a study letter, each with a colour of its own (#205): an element with `data-section` takes
 * `--study-color` and `--study-soft` from the style sheet, and so do the elements in it. The number or the heading
 * always says which section it is.
 */
export const openingSection = 1
export const pointSection = (point: 1 | 2 | 3 | 4) => point + 1
export const closingSection = 6
