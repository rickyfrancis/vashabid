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

type Data = Record<string, unknown>

function synonymData(synonym: PreparedSynonym) {
  return {
    flagged: synonym.flagged,
    kind: synonym.kind,
    linkedWord: synonym.linkedWord,
    term: synonym.term,
    usageLabels: [...synonym.usageLabels],
  }
}

function topSynonymData(synonym: PreparedTopSynonym) {
  return {
    kind: synonym.kind,
    linkedWord: synonym.linkedWord,
    term: synonym.term,
    usageLabels: [...synonym.usageLabels],
  }
}

/** The meaning fields of a word as the Wörter import writes them. */
export function meaningFieldsData(word: PreparedWordMeanings) {
  return {
    meanings: (word.meanings ?? []).map((meaning) => ({
      definitionGerman: meaning.definitionGerman,
      englishGloss: meaning.englishGloss,
      englishTerms: meaning.englishTerms.map((term) => ({ term })),
      homograph: meaning.homograph,
      meaningId: meaning.meaningId,
      qualifier: meaning.qualifier,
      synonyms: meaning.synonyms.map(synonymData),
      usageLabels: [...meaning.usageLabels],
    })),
    topSynonyms: (word.topSynonyms ?? []).map(topSynonymData),
    wordSynonyms: (word.wordSynonyms ?? []).map(synonymData),
  }
}

function rows(value: unknown): Data[] {
  return Array.isArray(value) ? (value as Data[]) : []
}

function labels(row: Data): unknown[] {
  return Array.isArray(row.usageLabels) ? row.usageLabels : []
}

function synonymValues(row: Data) {
  return {
    flagged: row.flagged === true,
    kind: row.kind ?? null,
    linkedWord: row.linkedWord ?? null,
    term: row.term ?? null,
    usageLabels: labels(row),
  }
}

/**
 * The meaning fields of a stored word (or of the import's own data) as plain
 * values for the fingerprint: no row ids, absent as `null`. Empty meaning
 * fields are left out, so a fingerprint stored before words had meanings
 * still matches a word that has none.
 */
export function importedMeaningValues(source: Data): Data {
  const values = {
    meanings: rows(source.meanings).map((meaning) => ({
      definitionGerman: meaning.definitionGerman ?? null,
      englishGloss: meaning.englishGloss ?? null,
      englishTerms: rows(meaning.englishTerms).map((row) => row.term ?? null),
      homograph: meaning.homograph ?? null,
      meaningId: meaning.meaningId ?? null,
      qualifier: meaning.qualifier ?? null,
      synonyms: rows(meaning.synonyms).map(synonymValues),
      usageLabels: labels(meaning),
    })),
    topSynonyms: rows(source.topSynonyms).map((row) => ({
      kind: row.kind ?? null,
      linkedWord: row.linkedWord ?? null,
      term: row.term ?? null,
      usageLabels: labels(row),
    })),
    wordSynonyms: rows(source.wordSynonyms).map(synonymValues),
  }
  return Object.fromEntries(Object.entries(values).filter(([, list]) => list.length > 0))
}
