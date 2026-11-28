/**
 * The grammatical values of word forms (nouns, adjectives, prepositions), as
 * stable values the Wörter import maps Wörter's German names to.
 */

/** The four cases in the order German grammars list them. */
export const grammaticalCases = ['nominative', 'accusative', 'dative', 'genitive'] as const
export type GrammaticalCase = (typeof grammaticalCases)[number]

/** The German case names learners meet (Nominativ, Akkusativ…). */
export const grammaticalCaseNames: Record<GrammaticalCase, string> = {
  accusative: 'Akkusativ',
  dative: 'Dativ',
  genitive: 'Genitiv',
  nominative: 'Nominativ',
}

export const grammaticalNumbers = ['singular', 'plural'] as const
export type GrammaticalNumber = (typeof grammaticalNumbers)[number]

export const grammaticalNumberNames: Record<GrammaticalNumber, string> = {
  plural: 'Plural',
  singular: 'Singular',
}

export const nounArticles = ['der', 'die', 'das'] as const
export type NounArticle = (typeof nounArticles)[number]
