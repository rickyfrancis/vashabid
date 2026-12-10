import type { WordType } from '@/features/words/constants'
import type { GrammaticalCase } from '@/features/words/forms'
import type { ExampleKind } from './examples'

/**
 * A word's relations as the Wörter import writes them (#25): its
 * collocations, the fixed prepositions of an adjective or noun, its family,
 * the common compounds that contain it and how it is built. Links to other
 * words are import keys (lemma|part of speech) of list words, which the word
 * page resolves, as #22's synonyms do.
 */

/** Wörter's collocation patterns, as kebab-case values (`verb_object` → `verb-object`). */
export const collocationPatterns = [
  'verb-object',
  'adjective-noun',
  'verb-prep-noun',
  'verb-preposition',
  'verb-adverb',
  'noun-preposition',
  'adjective-preposition',
] as const

export type CollocationPattern = (typeof collocationPatterns)[number]

/**
 * Which list of fixed prepositions a collocation is also in: a verb's
 * prepositions (Wörter's `words.prepositions`, #21) or an adjective's or
 * noun's fixed prepositions (`fixed_prepositions`).
 */
export const collocationFixedLists = ['verb-prepositions', 'fixed-prepositions'] as const

export type CollocationFixedList = (typeof collocationFixedLists)[number]

/** A sentence that shows a relation in use, with its English. */
export interface PreparedRelationExample {
  englishTranslation: null | string
  germanSentence: string
  kind: ExampleKind
  /** The news article's page, for a news sentence. */
  link: null | string
}

/** Measured figures of a collocation (read-only in the admin). */
export interface PreparedCollocationMeasures {
  /** Share of the sentences with the collocation's case, 0 to 1. */
  caseShare: null | number
  /** Sentences the two words occur in together. */
  count: number
  /** Association score in the Leipzig news corpus. */
  leipzigScore: null | number
  /** Association score of the two words. */
  score: number
}

export interface PreparedCollocation {
  example: PreparedRelationExample
  /** Also one of the word's fixed prepositions. */
  fixed: CollocationFixedList | null
  /** The case of the fixed preposition. */
  fixedCase: GrammaticalCase | null
  grammaticalCase: GrammaticalCase | null
  measures: PreparedCollocationMeasures
  partner: string
  /** Import key of the list word the partner is, if it is one. */
  partnerWord: null | string
  partnerWordType: WordType
  pattern: CollocationPattern
  /** The collocation as a phrase (vor Angst zittern). */
  phrase: null | string
  preposition: null | string
  /**
   * Weaker than the word's other collocations; imported, not shown (see the
   * field's description).
   */
  weak: boolean
}

/** A word's relations: each list only where Wörter has one. */
export interface PreparedWordRelations {
  collocations?: PreparedCollocation[]
}
