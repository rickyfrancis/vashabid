import { DatabaseSync } from 'node:sqlite'

import { formLookupOf, iPlusOneScores, linkSentence, type FormLookup } from '@/features/token-links'

import type { PreparedWord } from './bundle'
import type { PreparedExample } from './examples'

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
  examples: number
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
    examples: examples.length,
    otherWordsMaxBatchMatch: 0,
    unknownWordsMatch: 0,
  }
  for (const example of examples) {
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
