import { DatabaseSync } from 'node:sqlite'

import type { PreparedWord } from './bundle'
import { exampleImportKey, type ExampleKind, type PreparedExample } from './examples'
import { readMeaningIdsBySense } from './meanings-prepare'

/**
 * The columns prepare reads from Wörter's `examples`. Left out (spec #15):
 * `source_id` and the recording's license, author and attribution link;
 * `source` only names the example kind and is not kept.
 */
interface ExampleRow {
  audio_url: null | string
  date: null | string
  de: string
  en: null | string
  max_batch: null | number
  sense_id: null | number
  sort: number
  source: string
  source_url: null | string
  unknown: null | number
  word_id: number
}

const kindsBySource: Record<string, ExampleKind> = {
  'leipzig-news': 'news-sentence',
  opensubtitles: 'film-tv-line',
  tatoeba: 'learner-sentence',
  verbformen: 'dictionary-example',
  wiktionary: 'dictionary-example',
  'wiktionary-en': 'dictionary-example',
}

function cleanText(value: null | string): null | string {
  const trimmed = value?.trim() ?? ''
  return trimmed.length > 0 ? trimmed : null
}

function toKind(row: ExampleRow, headword: string): ExampleKind {
  const kind = kindsBySource[row.source]
  if (!kind) {
    throw new Error(`Unknown Wörter example source "${row.source}" for an example of ${headword}`)
  }
  return kind
}

/**
 * The example's import key: its word's import key and the German sentence. A
 * word with the same sentence twice (Wörter has one: a learner sentence that
 * is also a news sentence) keeps both: the later one's key names its kind
 * too. The same sentence twice with one kind stops prepare, so no example
 * collides with or silently replaces another.
 */
function uniqueImportKey(
  taken: Set<string>,
  word: Pick<PreparedWord, 'headword' | 'importKey'>,
  germanSentence: string,
  kind: ExampleKind,
): string {
  const plain = exampleImportKey(word.importKey, germanSentence)
  const withKind = `${plain}|${kind}`
  if (taken.has(withKind)) {
    throw new Error(`${word.headword} has the example "${germanSentence}" twice`)
  }
  // The first one takes the plain key and reserves its kind's key.
  const importKey = taken.has(plain) ? withKind : plain
  taken.add(plain)
  taken.add(withKind)
  return importKey
}

/**
 * prepare: Wörter's `examples` → the examples of the given words (by Wörter's
 * word id), in Wörter's order per word. Opens the database read-only.
 */
export function readExamples(
  databasePath: string,
  words: ReadonlyMap<number, Pick<PreparedWord, 'headword' | 'importKey'>>,
): PreparedExample[] {
  const database = new DatabaseSync(databasePath, { readOnly: true })
  try {
    const meaningIDs = readMeaningIdsBySense(database, words)
    const rows = database
      .prepare(
        `SELECT word_id, sort, de, en, source, source_url, date, audio_url, sense_id, max_batch, unknown
         FROM examples ORDER BY word_id, sort, id`,
      )
      .all() as unknown as ExampleRow[]

    const examples: PreparedExample[] = []
    const importKeys = new Set<string>()
    for (const row of rows) {
      const word = words.get(row.word_id)
      if (!word) continue
      const kind = toKind(row, word.headword)
      const germanSentence = cleanText(row.de)
      if (!germanSentence) throw new Error(`An example of ${word.headword} has no German sentence`)
      const news = kind === 'news-sentence'
      const importKey = uniqueImportKey(importKeys, word, germanSentence, kind)
      examples.push({
        englishTranslation: cleanText(row.en),
        germanSentence,
        importKey,
        kind,
        meaningId: row.sense_id === null ? null : (meaningIDs.get(row.sense_id) ?? null),
        newsArticleUrl: news ? cleanText(row.source_url) : null,
        newsDate: news ? cleanText(row.date) : null,
        order: row.sort,
        otherWordsMaxBatch: row.max_batch,
        recordingUrl: cleanText(row.audio_url),
        unknownWords: row.unknown,
        word: word.importKey,
      })
    }
    return examples
  } finally {
    database.close()
  }
}
