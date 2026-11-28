/**
 * Wörter's 12 parts of speech. Values are Wörter's own names in kebab-case
 * (`article/determiner` → `article-determiner`, `preposition (contraction)` →
 * `preposition-contraction`), so the Wörter import maps them one to one.
 * Phrases and idioms are not parts of speech; they get their own collection.
 */
export const wordTypes = [
  'noun',
  'verb',
  'adjective',
  'adverb',
  'preposition',
  'conjunction',
  'interjection',
  'pronoun',
  'numeral',
  'article-determiner',
  'preposition-contraction',
  'particle',
] as const

export type WordType = (typeof wordTypes)[number]

/** The parts of speech as the admin shows them. */
export const wordTypeNames: Record<WordType, string> = {
  adjective: 'Adjective',
  adverb: 'Adverb',
  'article-determiner': 'Article / determiner',
  conjunction: 'Conjunction',
  interjection: 'Interjection',
  noun: 'Noun',
  numeral: 'Numeral',
  particle: 'Particle',
  preposition: 'Preposition',
  'preposition-contraction': 'Preposition (contraction)',
  pronoun: 'Pronoun',
  verb: 'Verb',
}

/**
 * Wörter's usage labels as stable kebab-case values. A word can carry several.
 * The order follows Wörter's list: tone first, then style and age, then region.
 */
export const wordUsageLabels = [
  'vulgar',
  'offensive',
  'derogatory',
  'impolite',
  'slang',
  'colloquial',
  'euphemistic',
  'humorous',
  'formal',
  'literary',
  'outdated',
  'archaic',
  'historical',
  'rare',
  'figurative',
  'austrian',
  'swiss',
  'regional',
  'regional-gdr',
] as const

export type WordUsageLabel = (typeof wordUsageLabels)[number]

/** The usage labels as the admin shows them, in the glossary's wording. */
export const wordUsageLabelNames: Record<WordUsageLabel, string> = {
  archaic: 'Archaic',
  austrian: 'Austrian',
  colloquial: 'Colloquial',
  derogatory: 'Derogatory',
  euphemistic: 'Euphemistic',
  figurative: 'Figurative',
  formal: 'Formal',
  historical: 'Historical',
  humorous: 'Humorous',
  impolite: 'Impolite',
  literary: 'Literary',
  offensive: 'Offensive',
  outdated: 'Outdated',
  rare: 'Rare',
  regional: 'Regional',
  'regional-gdr': 'Regional (GDR)',
  slang: 'Slang',
  swiss: 'Swiss',
  vulgar: 'Vulgar',
}

export const WORD_BROWSE_PAGE_SIZE = 6
