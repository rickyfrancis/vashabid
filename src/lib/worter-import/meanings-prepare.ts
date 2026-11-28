import { DatabaseSync } from 'node:sqlite'

import { wordUsageLabels, type WordUsageLabel } from '@/features/words/constants'
import type { PreparedWord } from './bundle'
import { meaningIdsOf } from './meaning-ids'
import type {
  PreparedMeaning,
  PreparedSynonym,
  PreparedTopSynonym,
  PreparedWordMeanings,
  SynonymKind,
} from './meanings'
import { kebab } from './prepare'

interface SenseRow {
  definition_de: null | string
  english: null | string
  gloss_en: null | string
  homograph: null | number
  id: number
  qualifier: null | string
  source: string
  source_sense: null | string
  usage: null | string
  word_id: number
}

interface SynonymRow {
  flagged: number
  kind: string
  sense_id: null | number
  term: string
  term_word_id: null | number
  usage: null | string
  word_id: number
}

/** A word's top synonyms and antonyms, as Wörter keeps them on `words`. */
interface TopSynonymRow {
  antonyms: null | string
  synonym_usage: null | string
  synonyms: null | string
  word_id: number
}

function cleanText(value: null | string): null | string {
  const trimmed = value?.trim() ?? ''
  return trimmed.length > 0 ? trimmed : null
}

function stringList(value: null | string, what: string): string[] {
  if (value === null || value.trim() === '') return []
  const parsed: unknown = JSON.parse(value)
  if (!Array.isArray(parsed) || parsed.some((entry) => typeof entry !== 'string')) {
    throw new Error(`Wörter ${what} is not a list of strings`)
  }
  return parsed as string[]
}

/** Trimmed, without empty or repeated entries, in Wörter's order. */
function cleanList(value: null | string, what: string): string[] {
  const entries = stringList(value, what)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
  return [...new Set(entries)]
}

/** Wörter's usage strings as Vashabid's usage labels; an unknown one stops prepare. */
export function toUsageLabels(value: null | string, what: string): WordUsageLabel[] {
  return [
    ...new Set(
      stringList(value, `usage labels of ${what}`).map((label) => {
        const usageLabel = kebab(label)
        if (!(wordUsageLabels as readonly string[]).includes(usageLabel)) {
          throw new Error(`Unknown Wörter usage label "${label}" for ${what}`)
        }
        return usageLabel as WordUsageLabel
      }),
    ),
  ]
}

function readSenses(database: DatabaseSync): SenseRow[] {
  return database
    .prepare(
      `SELECT id, word_id, homograph, source, source_sense, definition_de, english, gloss_en, qualifier, usage
       FROM senses ORDER BY word_id, sort, id`,
    )
    .all() as unknown as SenseRow[]
}

function readSynonyms(database: DatabaseSync): SynonymRow[] {
  return database
    .prepare(
      `SELECT word_id, sense_id, kind, term, usage, flagged, term_word_id
       FROM synonyms ORDER BY word_id, sort, rowid`,
    )
    .all() as unknown as SynonymRow[]
}

function readTopSynonyms(database: DatabaseSync): TopSynonymRow[] {
  return database
    .prepare(`SELECT id AS word_id, synonyms, synonym_usage, antonyms FROM words`)
    .all() as unknown as TopSynonymRow[]
}

function toKind(kind: string, what: string): SynonymKind {
  if (kind !== 'synonym' && kind !== 'antonym') {
    throw new Error(`Unknown Wörter synonym kind "${kind}" for ${what}`)
  }
  return kind
}

/** Wörter's `synonym_usage`: a JSON object from term to usage strings. */
function topUsage(value: null | string, what: string): Map<string, WordUsageLabel[]> {
  if (value === null || value.trim() === '') return new Map()
  const parsed: unknown = JSON.parse(value)
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`Wörter synonym usage of ${what} is not an object`)
  }
  return new Map(
    Object.entries(parsed).map(([term, labels]) => [
      term.trim(),
      toUsageLabels(JSON.stringify(labels), `the synonym ${term} of ${what}`),
    ]),
  )
}

function groupByWord<TRow extends { word_id: number }>(rows: TRow[]): Map<number, TRow[]> {
  const groups = new Map<number, TRow[]>()
  for (const row of rows) {
    const group = groups.get(row.word_id)
    if (group) group.push(row)
    else groups.set(row.word_id, [row])
  }
  return groups
}

/**
 * The meaning fields of every Wörter word (given by Wörter's word id, with
 * its identity already prepared), by Wörter's word id. A sense's `source` and
 * `source_sense` are provenance: they name the meaning id and never become
 * content.
 */
export function readWordMeanings(
  databasePath: string,
  words: ReadonlyMap<number, Pick<PreparedWord, 'headword' | 'importKey'>>,
): Map<number, Required<PreparedWordMeanings>> {
  const database = new DatabaseSync(databasePath, { readOnly: true })
  try {
    const sensesByWord = groupByWord(readSenses(database))
    const synonymsByWord = groupByWord(readSynonyms(database))
    const topByWord = new Map(readTopSynonyms(database).map((row) => [row.word_id, row]))
    const byWord = new Map<number, Required<PreparedWordMeanings>>()

    for (const [wordID, word] of words) {
      const senses = sensesByWord.get(wordID) ?? []
      const meaningIds = meaningIdsOf(word.importKey, senses)
      const what = `a meaning of ${word.headword}`
      const meaningIdOfSense = new Map(senses.map((sense, index) => [sense.id, meaningIds[index]]))
      const synonymRows = synonymsByWord.get(wordID) ?? []
      const synonyms = synonymRows.map(
        (row): PreparedSynonym => ({
          flagged: row.flagged === 1,
          kind: toKind(row.kind, word.headword),
          linkedWord:
            row.term_word_id === null ? null : (words.get(row.term_word_id)?.importKey ?? null),
          meaningId: row.sense_id === null ? null : (meaningIdOfSense.get(row.sense_id) ?? null),
          term: row.term.trim(),
          usageLabels: toUsageLabels(row.usage, `the synonym ${row.term} of ${word.headword}`),
        }),
      )
      const meanings = senses.map(
        (sense, index): PreparedMeaning => ({
          definitionGerman: cleanText(sense.definition_de),
          englishGloss: cleanText(sense.gloss_en),
          englishTerms: cleanList(sense.english, `English of ${what}`),
          homograph: sense.homograph ?? null,
          meaningId: meaningIds[index],
          qualifier: cleanText(sense.qualifier),
          usageLabels: toUsageLabels(sense.usage, what),
        }),
      )
      byWord.set(wordID, {
        meanings,
        synonyms,
        topSynonyms: topSynonymsOf(topByWord.get(wordID), synonymRows, words, word.headword),
      })
    }
    return byWord
  } finally {
    database.close()
  }
}

/**
 * The word's top synonyms, then its top antonyms, in Wörter's order. Wörter
 * keeps usage labels for the top synonyms only. A top term links to the list
 * word its row in `synonyms` names.
 */
function topSynonymsOf(
  top: TopSynonymRow | undefined,
  synonymRows: readonly SynonymRow[],
  words: ReadonlyMap<number, Pick<PreparedWord, 'importKey'>>,
  headword: string,
): PreparedTopSynonym[] {
  if (!top) return []
  const usage = topUsage(top.synonym_usage, headword)
  const linkedWord = (kind: SynonymKind, term: string) => {
    const row = synonymRows.find(
      (candidate) =>
        candidate.kind === kind && candidate.term.trim() === term && candidate.term_word_id !== null,
    )
    return row?.term_word_id == null ? null : (words.get(row.term_word_id)?.importKey ?? null)
  }
  const list = (value: null | string, kind: SynonymKind): PreparedTopSynonym[] =>
    cleanList(value, `top ${kind}s of ${headword}`).map((term) => ({
      kind,
      linkedWord: linkedWord(kind, term),
      term,
      usageLabels: kind === 'synonym' ? (usage.get(term) ?? []) : [],
    }))
  return [...list(top.synonyms, 'synonym'), ...list(top.antonyms, 'antonym')]
}

/**
 * Wörter's sense id → the meaning id of that sense (#22), for every sense of
 * the given words (by Wörter's word id): what examples point at.
 */
export function readMeaningIdsBySense(
  database: DatabaseSync,
  words: ReadonlyMap<number, Pick<PreparedWord, 'importKey'>>,
): Map<number, string> {
  const meaningIDs = new Map<number, string>()
  for (const [wordID, senses] of groupByWord(readSenses(database))) {
    const word = words.get(wordID)
    if (!word) continue
    const ids = meaningIdsOf(word.importKey, senses)
    senses.forEach((sense, index) => meaningIDs.set(sense.id, ids[index]))
  }
  return meaningIDs
}
