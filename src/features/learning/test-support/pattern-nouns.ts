import type { PatternNoun } from '../patterns'
import type { WordId } from '../types'

/** A noun's eight cells as Wörter gives them, in its order: nominative, accusative, dative, genitive; null for a number it lacks. */
type Cells = readonly [string, string, string, string]

export function patternNoun(
  wordId: WordId,
  gender: PatternNoun['gender'],
  singular: Cells | null,
  plural: Cells | null,
): PatternNoun {
  const row = (cells: Cells | null) =>
    cells ? { accusative: cells[1], dative: cells[2], genitive: cells[3], nominative: cells[0] } : {}
  return { forms: { plural: row(plural), singular: row(singular) }, gender, wordId }
}

// As in Wörter's `noun_cases`.
export const mann = patternNoun(
  81,
  'der',
  ['der Mann', 'den Mann', 'dem Mann / dem Manne', 'des Mannes / des Manns'],
  ['die Männer / die Mannen', 'die Männer / die Mannen', 'den Männern / den Mannen', 'der Männer / der Mannen'],
)
export const frau = patternNoun(112, 'die', ['die Frau', 'die Frau', 'der Frau', 'der Frau'], ['die Frauen', 'die Frauen', 'den Frauen', 'der Frauen'])
export const kind = patternNoun(
  143,
  'das',
  ['das Kind', 'das Kind', 'dem Kind / dem Kinde', 'des Kindes / des Kinds'],
  ['die Kinder', 'die Kinder', 'den Kindern', 'der Kinder'],
)
export const junge = patternNoun(
  172,
  'der',
  ['der Junge', 'den Jungen', 'dem Jungen', 'des Jungen'],
  ['die Jungen / die Jungs / die Jungens', 'die Jungen / die Jungs / die Jungens', 'den Jungen / den Jungs / den Jungens', 'der Jungen / der Jungs / der Jungens'],
)
export const name = patternNoun(196, 'der', ['der Name', 'den Namen', 'dem Namen', 'des Namens'], ['die Namen', 'die Namen', 'den Namen', 'der Namen'])
export const herz = patternNoun(361, 'das', ['das Herz', 'das Herz', 'dem Herzen / dem Herz', 'des Herzens / des Herzes'], ['die Herzen', 'die Herzen', 'den Herzen', 'der Herzen'])
export const leute = patternNoun(144, null, null, ['die Leute', 'die Leute', 'den Leuten', 'der Leute'])
export const obst = patternNoun(3000, 'das', ['das Obst', 'das Obst', 'dem Obst / dem Obste', 'des Obstes / des Obsts'], null)
