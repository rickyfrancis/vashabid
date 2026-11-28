import type { WordUsageLabel } from '@/features/words/constants'

/**
 * A word's meanings as the Wörter import writes them: one per Wörter sense,
 * in Wörter's order, each with a fixed meaning id (see `meaning-ids.ts`).
 */
export interface PreparedMeaning {
  definitionGerman: null | string
  englishGloss: null | string
  /** Most common first. */
  englishTerms: string[]
  homograph: null | number
  /** Fixed across reorders, rewrites and Wörter versions. */
  meaningId: string
  qualifier: null | string
  synonyms: PreparedSynonym[]
  usageLabels: WordUsageLabel[]
}

export type SynonymKind = 'antonym' | 'synonym'

/** A synonym or antonym of a meaning, or of the word as a whole. */
export interface PreparedSynonym {
  flagged: boolean
  kind: SynonymKind
  /** The import key of the list word the term is, if it is one. */
  linkedWord: null | string
  term: string
  usageLabels: WordUsageLabel[]
}

/** One of the word's top synonyms or antonyms (Wörter's short lists). */
export interface PreparedTopSynonym {
  kind: SynonymKind
  linkedWord: null | string
  term: string
  usageLabels: WordUsageLabel[]
}

/** The meaning fields of a prepared word. */
export interface PreparedWordMeanings {
  meanings?: PreparedMeaning[]
  /** The word's top synonyms and antonyms. */
  topSynonyms?: PreparedTopSynonym[]
  /** Synonyms Wörter gives the word as a whole, not a single meaning. */
  wordSynonyms?: PreparedSynonym[]
}
