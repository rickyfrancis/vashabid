import { DatabaseSync } from 'node:sqlite'

import { formLookupOf, iPlusOneScores, linkSentence, type FormLookup } from '@/features/token-links'

import type { PreparedWord } from './bundle'
import type { PreparedExample } from './examples'
import type { ImportReferences } from './imported-collection'

/**
 * One word of a prepared sentence: its span and the import key of the list
 * word it links to (none for a word the list lacks). Load turns the key into
 * the stored word's id.
 */
export interface PreparedTokenLink {
  end: number
  start: number
  word: null | string
}

/** The forms Wörter saw a word in, by rank (a measured figure, lower-case, Wörter's order). */
export function readFormsSeen(databasePath: string): Map<number, string[]> {
  const database = new DatabaseSync(databasePath, { readOnly: true })
  try {
    const rows = database.prepare('SELECT rank, forms_seen FROM words').all() as unknown as {
      forms_seen: null | string
      rank: number
    }[]
    return new Map(
      rows.map((row) => {
        const parsed: unknown = row.forms_seen ? JSON.parse(row.forms_seen) : []
        const forms = Array.isArray(parsed) ? parsed.filter((form): form is string => typeof form === 'string') : []
        return [row.rank, forms]
      }),
    )
  } finally {
    database.close()
  }
}

/** The form lookup over Wörter's words (their forms from its form tables and forms seen), by import key. */
export function preparedFormLookup(words: readonly PreparedWord[]): FormLookup<string> {
  return formLookupOf(words.map((word) => ({ ...word, ref: word.importKey })))
}

/** A sentence's token links, by import key. */
export function preparedTokenLinks(sentence: string, lookup: FormLookup<string>): PreparedTokenLink[] {
  return linkSentence(sentence, lookup).map((token) => ({
    end: token.end,
    start: token.start,
    word: token.word?.ref ?? null,
  }))
}

/**
 * How the linker's i+1 scores compare with the ones Wörter stores (which
 * prepare keeps, ADR 0005): the share of examples where both match, and the
 * kinds of disagreement. It checks the derivation, not Wörter.
 */
export interface ScoreAgreement {
  bothMatch: number
  disagreements: {
    'other words’ highest batch higher': number
    'other words’ highest batch lower': number
    'unknown words fewer': number
    'unknown words more': number
  }
  /** A word's examples, scored for the word: its other words' highest batch and the unknown words. */
  examples: number
  /**
   * A grammar topic's examples (#31), apart: they have no own word, so
   * Wörter gives the highest batch of all their words (`allWordsMaxBatch`)
   * and no unknown count. Absent in bundles prepared before #31.
   */
  grammarExamples?: {
    allWordsMaxBatchMatch: number
    disagreements: { 'all words’ highest batch higher': number; 'all words’ highest batch lower': number }
    examples: number
  }
  otherWordsMaxBatchMatch: number
  unknownWordsMatch: number
}

/** The linker's agreement with Wörter's stored i+1 scores over the given examples. */
export function scoreAgreement(examples: readonly PreparedExample[], lookup: FormLookup<string>): ScoreAgreement {
  const agreement: ScoreAgreement = {
    bothMatch: 0,
    disagreements: {
      'other words’ highest batch higher': 0,
      'other words’ highest batch lower': 0,
      'unknown words fewer': 0,
      'unknown words more': 0,
    },
    examples: 0,
    grammarExamples: {
      allWordsMaxBatchMatch: 0,
      disagreements: { 'all words’ highest batch higher': 0, 'all words’ highest batch lower': 0 },
      examples: 0,
    },
    otherWordsMaxBatchMatch: 0,
    unknownWordsMatch: 0,
  }
  for (const example of examples) {
    if (example.word === null && example.grammarTopic) {
      const grammar = agreement.grammarExamples!
      // No own word: every linked word counts.
      const batch =
        iPlusOneScores(linkSentence(example.germanSentence, lookup), null).otherWordsMaxBatch -
        (example.allWordsMaxBatch ?? 0)
      grammar.examples++
      if (batch === 0) grammar.allWordsMaxBatchMatch++
      else grammar.disagreements[batch > 0 ? 'all words’ highest batch higher' : 'all words’ highest batch lower']++
      continue
    }
    agreement.examples++
    const linked = iPlusOneScores(linkSentence(example.germanSentence, lookup), example.word)
    const batch = linked.otherWordsMaxBatch - (example.otherWordsMaxBatch ?? 0)
    const unknown = linked.unknownWords - (example.unknownWords ?? 0)
    if (batch === 0) agreement.otherWordsMaxBatchMatch++
    else agreement.disagreements[batch > 0 ? 'other words’ highest batch higher' : 'other words’ highest batch lower']++
    if (unknown === 0) agreement.unknownWordsMatch++
    else agreement.disagreements[unknown > 0 ? 'unknown words more' : 'unknown words fewer']++
    if (batch === 0 && unknown === 0) agreement.bothMatch++
  }
  return agreement
}

/** A token link as an example stores it: the linked word by its stored id. */
export interface StoredTokenLink {
  end: number
  start: number
  word: null | number
}

/**
 * The token links load writes: each import key resolved to the stored id of
 * its word, from the words loaded before. A word the bundle does not hold (a
 * subset) links to none, as the admin's relink would.
 */
export function storedTokenLinks(
  tokens: readonly PreparedTokenLink[] | undefined,
  references: ImportReferences,
): StoredTokenLink[] {
  return (tokens ?? []).map((token) => ({
    end: token.end,
    start: token.start,
    word: token.word === null ? null : (references.words?.get(token.word) ?? null),
  }))
}

function relationshipID(value: unknown): unknown {
  return value !== null && typeof value === 'object' ? (value as { id?: unknown }).id : value
}

/**
 * The token links of a stored example or of the import's data, as plain
 * values for the fingerprint. An example without any projects to nothing, so
 * the fingerprints of examples stored before #24 keep their hash.
 */
export function tokenLinksValues(source: Record<string, unknown>): { tokenLinks?: StoredTokenLink[] } {
  const value = source.tokenLinks
  if (!Array.isArray(value) || value.length === 0) return {}
  return {
    tokenLinks: (value as Record<string, unknown>[]).map((token) => ({
      end: Number(token.end),
      start: Number(token.start),
      word: (relationshipID(token.word) as null | number | undefined) ?? null,
    })),
  }
}

/** A word's forms seen as plain values for the fingerprint; none projects to nothing (#24). */
export function formsSeenValues(source: Record<string, unknown>): { formsSeen?: string[] } {
  const value = source.formsSeen
  if (!Array.isArray(value) || value.length === 0) return {}
  return { formsSeen: value.map(String) }
}
