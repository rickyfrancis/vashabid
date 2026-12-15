import { DatabaseSync } from 'node:sqlite'

import type { PreparedWord } from './bundle'
import { exampleImportKey, exampleKindOfSource, type ExampleKind, type PreparedExample } from './examples'
import { readMeaningIdsBySense } from './meanings-prepare'
import { readRecordingCredit, type RecordingColumns } from './recording-credit'

/**
 * The columns prepare reads from Wörter's `examples`, the recording's credit
 * among them (#54). Left out (spec #15): `source_id`; `source` only names the
 * example kind and is not kept.
 */
interface ExampleRow extends RecordingColumns {
  date: null | string
  de: string
  en: null | string
  id: number
  max_batch: null | number
  sense_id: null | number
  sort: number
  source: string
  source_url: null | string
  unknown: null | number
  word_id: number
}

function cleanText(value: null | string): null | string {
  const trimmed = value?.trim() ?? ''
  return trimmed.length > 0 ? trimmed : null
}

function toKind(row: ExampleRow, headword: string): ExampleKind {
  return exampleKindOfSource(row.source, `an example of ${headword}`)
}

/**
 * The example's import key (`exampleImportKey`: word, kind, German sentence).
 * The same sentence twice with one kind for one word stops prepare, so no
 * example collides with or silently replaces another.
 */
function uniqueImportKey(
  taken: Set<string>,
  word: Pick<PreparedWord, 'headword' | 'importKey'>,
  germanSentence: string,
  kind: ExampleKind,
): string {
  const importKey = exampleImportKey(word.importKey, kind, germanSentence)
  if (taken.has(importKey)) {
    throw new Error(`${word.headword} has the example "${germanSentence}" twice`)
  }
  taken.add(importKey)
  return importKey
}

/**
 * prepare: Wörter's `examples` → the examples of the given words (by Wörter's
 * word id), in Wörter's order per word. Opens the database read-only.
 */
export function readExamples(
  databasePath: string,
  words: ReadonlyMap<number, Pick<PreparedWord, 'headword' | 'importKey'>>,
  /** The grammar topics in each example, by Wörter's example id (#31). */
  grammarTopicsByExample: ReadonlyMap<number, string[]> = new Map(),
): PreparedExample[] {
  const database = new DatabaseSync(databasePath, { readOnly: true })
  try {
    const meaningIDs = readMeaningIdsBySense(database, words)
    const rows = database
      .prepare(
        `SELECT id, word_id, sort, de, en, source, source_url, date, sense_id, max_batch, unknown,
                audio_url, audio_license, audio_by, audio_attribution_url
         FROM examples ORDER BY word_id, sort, id`,
      )
      .all() as unknown as ExampleRow[]

    // Token links are added by prepare, which holds every word's forms (#24).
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
        allWordsMaxBatch: null,
        englishTranslation: cleanText(row.en),
        germanSentence,
        grammarTopic: null,
        grammarTopics: grammarTopicsByExample.get(row.id) ?? [],
        importKey,
        kind,
        meaningId: row.sense_id === null ? null : (meaningIDs.get(row.sense_id) ?? null),
        newsArticleUrl: news ? cleanText(row.source_url) : null,
        newsDate: news ? cleanText(row.date) : null,
        order: row.sort,
        otherWordsMaxBatch: row.max_batch,
        ...readRecordingCredit(row),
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
