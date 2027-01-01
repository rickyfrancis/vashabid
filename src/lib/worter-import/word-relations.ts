import type { WordType } from '@/features/words/constants'
import type { GrammaticalCase } from '@/features/words/forms'
import type { ExampleKind } from './examples'
import type { ImportReferences } from './imported-collection'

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
  /**
   * The list words in the sentence, by import key, in order and each once,
   * the relation's own word left out: #24's token links as prepare finds
   * them. The word page judges them for "hide vulgar and offensive words".
   */
  words: string[]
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

/** How sure Wörter is of a fixed preposition: from a dictionary, measured as the object, or co-occurring. */
export const fixedPrepositionConfidences = ['dictionary', 'object', 'co-occurrence'] as const

export type FixedPrepositionConfidence = (typeof fixedPrepositionConfidences)[number]

/** Measured figures of a fixed preposition (read-only in the admin). */
export interface PreparedFixedPrepositionMeasures {
  /** Share of the sentences with the preposition's case, 0 to 1. */
  caseShare: null | number
  /** Sentences with the word and the preposition. */
  count: number
  /** How much more often the preposition goes with the word than with any word. */
  lift: null | number
  /** Sentences in which the preposition's phrase is the word's object. */
  objectCount: number
  /** Share of the word's sentences that have the preposition, 0 to 1. */
  share: null | number
}

/** The preposition an adjective or noun takes (stolz auf + Akk). */
export interface PreparedFixedPreposition {
  confidence: FixedPrepositionConfidence
  /** The word with its preposition and case (die Angst vor + Dat). */
  display: string
  english: null | string
  example: null | PreparedRelationExample
  grammaticalCase: GrammaticalCase | null
  measures: PreparedFixedPrepositionMeasures
  note: null | string
  preposition: string
}

/** How a family member is related to the word. */
export const familyRelations = [
  'base',
  'base-of-base',
  'derived',
  'derived-of-derived',
  'sibling',
  'related',
] as const

export type FamilyRelation = (typeof familyRelations)[number]

/** A member of the word's family (Angst → ängstlich). */
export interface PreparedFamilyMember {
  /** Steps from the word: 1, or 2 through `via`. */
  distance: number
  lemma: string
  /** Import key of the list word the member is, if it is one. */
  memberWord: null | string
  relation: FamilyRelation
  /** The member between the word and this one, two steps away. */
  via: null | string
  wordType: WordType
}

/** Where the word stands in a compound. */
export const compoundPositions = ['first', 'middle', 'last'] as const

export type CompoundPosition = (typeof compoundPositions)[number]

/** A common compound that contains the word (Angst → Angsthase). */
export interface PreparedCompound {
  /** Import key of the list word the compound is, if it is one. */
  compoundWord: null | string
  lemma: string
  /** The linking element after the word (Todesangst: es). */
  linking: null | string
  position: CompoundPosition | null
  wordType: WordType
}

/** How a word is built: from words, with prefixes and suffixes, or by conversion. */
export const wordPartKinds = ['compound', 'derivation', 'conversion'] as const

export type WordPartKind = (typeof wordPartKinds)[number]

export const wordPartRoles = ['part', 'prefix', 'suffix', 'linking'] as const

export type WordPartRole = (typeof wordPartRoles)[number]

/** One part of how the word is built (Abfahrt = ab + Fahrt). */
export interface PreparedWordPart {
  /** The part as it is written in the word. */
  form: null | string
  kind: WordPartKind
  lemma: null | string
  /** Import key of the list word the part is, if it is one. */
  partWord: null | string
  role: WordPartRole
  wordType: WordType | null
}

/** A word's relations: each list only where Wörter has one. */
export interface PreparedWordRelations {
  collocations?: PreparedCollocation[]
  compounds?: PreparedCompound[]
  wordFamily?: PreparedFamilyMember[]
  fixedPrepositions?: PreparedFixedPreposition[]
  wordParts?: PreparedWordPart[]
  /** Import keys (Wörter's topic ids) of the word's topic tags, in Wörter's order. */
  topics?: string[]
}

type Data = Record<string, unknown>

/** The topic tag of a Wörter topic id, for a word or one of its meanings (#235). */
export function topicTagID(word: { importKey: string }, topic: string, references: ImportReferences): number {
  const id = references['topic-tags']?.get(topic)
  if (id === undefined) throw new Error(`${word.importKey} has the topic ${topic}, which is not loaded`)
  return id
}

/** No example is an empty group: Payload's Postgres adapter cannot write a group that is null. */
const noExample = { englishTranslation: null, germanSentence: null, kind: null, link: null, words: null }
const exampleData = (example: null | PreparedRelationExample) => (example ? { ...example } : { ...noExample })

/** The relation fields of a word as the Wörter import writes them. */
export function wordRelationsData(
  word: PreparedWordRelations & { importKey: string },
  references: ImportReferences,
): Data {
  return {
    collocations: (word.collocations ?? []).map((collocation) => ({
      ...collocation,
      example: exampleData(collocation.example),
      measures: { ...collocation.measures },
    })),
    compounds: (word.compounds ?? []).map((compound) => ({ ...compound })),
    fixedPrepositions: (word.fixedPrepositions ?? []).map((preposition) => ({
      ...preposition,
      example: exampleData(preposition.example),
      measures: { ...preposition.measures },
    })),
    topicTags: (word.topics ?? []).map((topic) => topicTagID(word, topic, references)),
    wordFamily: (word.wordFamily ?? []).map((member) => ({ ...member })),
    wordParts: (word.wordParts ?? []).map((part) => ({ ...part })),
  }
}

export function relationshipID(value: unknown): unknown {
  return value !== null && typeof value === 'object' ? (value as { id?: unknown }).id : value
}

function rows(value: unknown): Data[] {
  return Array.isArray(value) ? (value as Data[]) : []
}

function group(value: unknown): Data {
  return value !== null && typeof value === 'object' ? (value as Data) : {}
}

/** An example as plain values: a group Postgres returns with nothing in it is no example. */
function exampleValues(value: unknown): Data | null {
  const example = group(value)
  if (example.germanSentence === null || example.germanSentence === undefined) return null
  return {
    englishTranslation: example.englishTranslation ?? null,
    germanSentence: example.germanSentence,
    kind: example.kind ?? null,
    link: example.link ?? null,
    words: Array.isArray(example.words) ? example.words : [],
  }
}

/**
 * The relation fields of a stored word (or of the import's own data) as
 * plain values for the fingerprint: no row ids, absent as `null`. Empty ones
 * are left out, so a fingerprint stored before #25 still matches a word that
 * has none.
 */
export function wordRelationsValues(source: Data): Data {
  const values: Record<string, unknown[]> = {
    collocations: rows(source.collocations).map((row) => {
      const measures = group(row.measures)
      return {
        example: exampleValues(row.example),
        fixed: row.fixed ?? null,
        fixedCase: row.fixedCase ?? null,
        grammaticalCase: row.grammaticalCase ?? null,
        measures: {
          caseShare: measures.caseShare ?? null,
          count: measures.count ?? null,
          leipzigScore: measures.leipzigScore ?? null,
          score: measures.score ?? null,
        },
        partner: row.partner ?? null,
        partnerWord: row.partnerWord ?? null,
        partnerWordType: row.partnerWordType ?? null,
        pattern: row.pattern ?? null,
        phrase: row.phrase ?? null,
        preposition: row.preposition ?? null,
        weak: row.weak === true,
      }
    }),
    compounds: rows(source.compounds).map((row) => ({
      compoundWord: row.compoundWord ?? null,
      lemma: row.lemma ?? null,
      linking: row.linking ?? null,
      position: row.position ?? null,
      wordType: row.wordType ?? null,
    })),
    fixedPrepositions: rows(source.fixedPrepositions).map((row) => {
      const measures = group(row.measures)
      return {
        confidence: row.confidence ?? null,
        display: row.display ?? null,
        english: row.english ?? null,
        example: exampleValues(row.example),
        grammaticalCase: row.grammaticalCase ?? null,
        measures: {
          caseShare: measures.caseShare ?? null,
          count: measures.count ?? null,
          lift: measures.lift ?? null,
          objectCount: measures.objectCount ?? null,
          share: measures.share ?? null,
        },
        note: row.note ?? null,
        preposition: row.preposition ?? null,
      }
    }),
    topicTags: rows(source.topicTags).map(relationshipID),
    wordFamily: rows(source.wordFamily).map((row) => ({
      distance: row.distance ?? null,
      lemma: row.lemma ?? null,
      memberWord: row.memberWord ?? null,
      relation: row.relation ?? null,
      via: row.via ?? null,
      wordType: row.wordType ?? null,
    })),
    wordParts: rows(source.wordParts).map((row) => ({
      form: row.form ?? null,
      kind: row.kind ?? null,
      lemma: row.lemma ?? null,
      partWord: row.partWord ?? null,
      role: row.role ?? null,
      wordType: row.wordType ?? null,
    })),
  }
  return Object.fromEntries(Object.entries(values).filter(([, list]) => list.length > 0))
}
