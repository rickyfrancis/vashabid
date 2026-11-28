import { DatabaseSync } from 'node:sqlite'

import { wordUsageLabels, type WordUsageLabel } from '@/features/words/constants'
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

/**
 * The meaning fields of every Wörter word, by Wörter's word id. Reads the
 * `senses` table only: a sense's `source` and `source_sense` are provenance
 * and never become content.
 */
export function readWordMeanings(
  databasePath: string,
  wordLabels: ReadonlyMap<number, string>,
): Map<number, Required<PreparedWordMeanings>> {
  const database = new DatabaseSync(databasePath, { readOnly: true })
  try {
    const byWord = new Map<number, Required<PreparedWordMeanings>>()
    const of = (wordID: number) => {
      let fields = byWord.get(wordID)
      if (!fields) {
        fields = { meanings: [], topSynonyms: [], wordSynonyms: [] }
        byWord.set(wordID, fields)
      }
      return fields
    }

    for (const sense of readSenses(database)) {
      const what = `a meaning of ${wordLabels.get(sense.word_id) ?? `word ${sense.word_id}`}`
      const meaning: PreparedMeaning = {
        definitionGerman: cleanText(sense.definition_de),
        englishGloss: cleanText(sense.gloss_en),
        englishTerms: cleanList(sense.english, `English of ${what}`),
        homograph: sense.homograph ?? null,
        meaningId: '',
        qualifier: cleanText(sense.qualifier),
        synonyms: [],
        usageLabels: toUsageLabels(sense.usage, what),
      }
      of(sense.word_id).meanings.push(meaning)
    }
    return byWord
  } finally {
    database.close()
  }
}
