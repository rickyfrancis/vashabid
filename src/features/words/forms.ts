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

/** The three adjective declensions: no article, after der, after ein/kein. */
export const adjectiveDeclensions = ['strong', 'weak', 'mixed'] as const
export type AdjectiveDeclension = (typeof adjectiveDeclensions)[number]

export const adjectiveDeclensionNames: Record<AdjectiveDeclension, string> = {
  mixed: 'Mixed',
  strong: 'Strong',
  weak: 'Weak',
}

/** The columns of a declension table: three genders and the plural. */
export const declensionGenders = ['masculine', 'feminine', 'neuter', 'plural'] as const
export type DeclensionGender = (typeof declensionGenders)[number]

export const declensionGenderNames: Record<DeclensionGender, string> = {
  feminine: 'Feminine',
  masculine: 'Masculine',
  neuter: 'Neuter',
  plural: 'Plural',
}
