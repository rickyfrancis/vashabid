import type { WordType } from './constants'

/**
 * Wörter's detailed German word types (#236), as stable kebab-case values
 * with the German term and the main type each is an exact form of. A word keeps its one main type; these say what else it is
 * (*während*: Subjunktion and Präposition) or what it is exactly (*deshalb*:
 * Konjunktionaladverb).
 */
const detailedTypes = {
  substantiv: { german: 'Substantiv', of: 'noun' },
  verb: { german: 'Verb', of: 'verb' },
  hilfsverb: { german: 'Hilfsverb', of: 'verb' },
  adjektiv: { german: 'Adjektiv', of: 'adjective' },
  adverb: { german: 'Adverb', of: 'adverb' },
  interrogativadverb: { german: 'Interrogativadverb', of: 'adverb' },
  konjunktionaladverb: { german: 'Konjunktionaladverb', of: 'adverb' },
  lokaladverb: { german: 'Lokaladverb', of: 'adverb' },
  modaladverb: { german: 'Modaladverb', of: 'adverb' },
  pronominaladverb: { german: 'Pronominaladverb', of: 'adverb' },
  temporaladverb: { german: 'Temporaladverb', of: 'adverb' },
  praeposition: { german: 'Präposition', of: 'preposition' },
  postposition: { german: 'Postposition', of: 'preposition' },
  kontraktion: { german: 'Kontraktion', of: 'preposition-contraction' },
  konjunktion: { german: 'Konjunktion', of: 'conjunction' },
  subjunktion: { german: 'Subjunktion', of: 'conjunction' },
  interjektion: { german: 'Interjektion', of: 'interjection' },
  grussformel: { german: 'Grußformel', of: 'interjection' },
  onomatopoetikum: { german: 'Onomatopoetikum', of: 'interjection' },
  artikel: { german: 'Artikel', of: 'article-determiner' },
  pronomen: { german: 'Pronomen', of: 'pronoun' },
  demonstrativpronomen: { german: 'Demonstrativpronomen', of: 'pronoun' },
  indefinitpronomen: { german: 'Indefinitpronomen', of: 'pronoun' },
  interrogativpronomen: { german: 'Interrogativpronomen', of: 'pronoun' },
  personalpronomen: { german: 'Personalpronomen', of: 'pronoun' },
  possessivpronomen: { german: 'Possessivpronomen', of: 'pronoun' },
  reflexivpronomen: { german: 'Reflexivpronomen', of: 'pronoun' },
  relativpronomen: { german: 'Relativpronomen', of: 'pronoun' },
  reziprokpronomen: { german: 'Reziprokpronomen', of: 'pronoun' },
  numerale: { german: 'Numerale', of: 'numeral' },
  wiederholungszahlwort: { german: 'Wiederholungszahlwort', of: 'numeral' },
  zahlklassifikator: { german: 'Zahlklassifikator', of: 'numeral' },
  partikel: { german: 'Partikel', of: 'particle' },
  abtoenungspartikel: { german: 'Abtönungspartikel', of: 'particle' },
  antwortpartikel: { german: 'Antwortpartikel', of: 'particle' },
  fokuspartikel: { german: 'Fokuspartikel', of: 'particle' },
  gradpartikel: { german: 'Gradpartikel', of: 'particle' },
  modalpartikel: { german: 'Modalpartikel', of: 'particle' },
  negationspartikel: { german: 'Negationspartikel', of: 'particle' },
  vergleichspartikel: { german: 'Vergleichspartikel', of: 'particle' },
} as const satisfies Record<string, { german: string; of: WordType }>

export type DetailedWordType = keyof typeof detailedTypes

export const detailedWordTypes = Object.keys(detailedTypes) as DetailedWordType[]

/** The German term, as Wörter and the admin name it. */
export const detailedWordTypeNames = Object.fromEntries(
  detailedWordTypes.map((type) => [type, detailedTypes[type].german]),
) as Record<DetailedWordType, string>

/** The detailed type that says no more than the main type. */
export const plainDetailedTypes: Record<WordType, DetailedWordType> = {
  adjective: 'adjektiv',
  adverb: 'adverb',
  'article-determiner': 'artikel',
  conjunction: 'konjunktion',
  interjection: 'interjektion',
  noun: 'substantiv',
  numeral: 'numerale',
  particle: 'partikel',
  preposition: 'praeposition',
  'preposition-contraction': 'kontraktion',
  pronoun: 'pronomen',
  verb: 'verb',
}

/**
 * The detailed types a word's page names. Wörter's list sometimes leaves the
 * main type out (*gegen*: only Gradpartikel); then it comes first, or the
 * page would say the word is something else.
 */
export function shownDetailedTypes(
  wordType: WordType,
  types: null | readonly DetailedWordType[] | undefined,
): DetailedWordType[] {
  if (!types || types.length === 0) return []
  return types.some((type) => detailedTypes[type].of === wordType) ? [...types] : [plainDetailedTypes[wordType], ...types]
}
