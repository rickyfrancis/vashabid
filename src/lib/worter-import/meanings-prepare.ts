import { DatabaseSync } from 'node:sqlite'

import { wordUsageLabels, type WordUsageLabel } from '@/features/words/constants'
import type { PreparedWord } from './bundle'
import { meaningIdsOf } from './meaning-ids'
import type { PreparedMeaning, PreparedWordMeanings } from './meanings'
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
    const byWord = new Map<number, Required<PreparedWordMeanings>>()

    for (const [wordID, word] of words) {
      const senses = sensesByWord.get(wordID) ?? []
      const meaningIds = meaningIdsOf(word.importKey, senses)
      const what = `a meaning of ${word.headword}`
      const meanings = senses.map(
        (sense, index): PreparedMeaning => ({
          definitionGerman: cleanText(sense.definition_de),
          englishGloss: cleanText(sense.gloss_en),
          englishTerms: cleanList(sense.english, `English of ${what}`),
          homograph: sense.homograph ?? null,
          meaningId: meaningIds[index],
          qualifier: cleanText(sense.qualifier),
          synonyms: [],
          usageLabels: toUsageLabels(sense.usage, what),
        }),
      )
      byWord.set(wordID, { meanings, topSynonyms: [], wordSynonyms: [] })
    }
    return byWord
  } finally {
    database.close()
  }
}
