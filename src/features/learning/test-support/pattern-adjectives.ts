import { adjectiveDeclensions, declensionGenders, grammaticalCases } from '@/features/words/forms'
import type { PatternAdjective } from '../adjective-patterns'
import type { WordId } from '../types'

/** A declension's cells as Wörter gives them: a row per case (nominative, accusative, dative, genitive), each masculine, feminine, neuter, plural. */
type Rows = readonly [string, string, string, string]

export function patternAdjective(
  wordId: WordId,
  lemma: string,
  declensions: Record<(typeof adjectiveDeclensions)[number], Rows> | null,
  nounIds: readonly WordId[] = [],
): PatternAdjective {
  const forms: PatternAdjective['forms'] = {}
  for (const declension of declensions ? adjectiveDeclensions : []) {
    declensions![declension].forEach((row, at) =>
      row.split(', ').forEach((form, gender) => {
        forms[`${declension} ${grammaticalCases[at]} ${declensionGenders[gender]}`] = form
      }),
    )
  }
  return { forms, lemma, nounIds, wordId }
}

/** The cells of *gut* in Wörter's `adjective_declension`, with another stem for an adjective declined like it. */
const likeGut = (stem: string): Record<(typeof adjectiveDeclensions)[number], Rows> => {
  const rows = (...cells: Rows) => cells.map((cell) => cell.replaceAll('gut', stem)) as unknown as Rows
  return {
    mixed: rows(
      'ein guter, eine gute, ein gutes, keine guten',
      'einen guten, eine gute, ein gutes, keine guten',
      'einem guten, einer guten, einem guten, keinen guten',
      'eines guten, einer guten, eines guten, keiner guten',
    ),
    strong: rows('guter, gute, gutes, gute', 'guten, gute, gutes, gute', 'gutem, guter, gutem, guten', 'guten, guter, guten, guter'),
    weak: rows(
      'der gute, die gute, das gute, die guten',
      'den guten, die gute, das gute, die guten',
      'dem guten, der guten, dem guten, den guten',
      'des guten, der guten, des guten, der guten',
    ),
  }
}

export const declined = (wordId: WordId, lemma: string, stem = lemma, nounIds: readonly WordId[] = []) =>
  patternAdjective(wordId, lemma, likeGut(stem), nounIds)

// As in Wörter's `adjective_declension`.
export const gut = declined(35, 'gut')
export const hoch = declined(306, 'hoch', 'hoh')
export const dunkel = declined(896, 'dunkel', 'dunkl')
export const teuer = declined(1137, 'teuer', 'teur')
export const egal = patternAdjective(299, 'egal', null)
/** Wörter gives colloquial endings (rosanen); standard German leaves it undeclined. */
export const rosa = declined(2976, 'rosa', 'rosan')
export const muede = declined(700, 'müde', 'müd')
