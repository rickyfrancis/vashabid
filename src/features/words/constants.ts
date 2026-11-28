export const wordTypes = [
  'noun',
  'verb',
  'adjective',
  'adverb',
  'preposition',
  'conjunction',
  'phrase',
  'idiom',
] as const

export type WordType = (typeof wordTypes)[number]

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
