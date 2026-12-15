import type { DatabaseSync } from 'node:sqlite'

import { exampleKindOfSource, grammarExampleImportKey, type PreparedExample } from './examples'
import { readRecordingCredit, type RecordingColumns } from './recording-credit'

/**
 * The columns prepare reads from Wörter's `grammar_examples`, the recording's
 * credit among them (#54). Left out (spec #15): `source_id`; `source` only
 * names the example kind and is not kept.
 */
interface GrammarExampleRow extends RecordingColumns {
  de: string
  en: null | string
  min_batch: null | number
  sort: number
  source: string
  topic_id: string
}

function cleanText(value: null | string): null | string {
  const trimmed = value?.trim() ?? ''
  return trimmed.length > 0 ? trimmed : null
}

/**
 * prepare: Wörter's `grammar_examples` → the examples of the given grammar
 * topics (by Wörter's topic id, in learning order), each owned by its topic
 * and carrying it as the grammar topic in it, in Wörter's order per topic.
 * An example of a topic Wörter has no topic for, an unknown source, or the
 * same sentence twice for one topic stops prepare.
 */
export function readGrammarExamples(
  database: DatabaseSync,
  allTopics: readonly { importKey: string }[],
  bundleTopics: readonly { importKey: string }[],
): PreparedExample[] {
  const rows = database
    .prepare(
      `SELECT topic_id, sort, de, en, source, min_batch,
              audio_url, audio_license, audio_by, audio_attribution_url
       FROM grammar_examples ORDER BY topic_id, sort, rowid`,
    )
    .all() as unknown as GrammarExampleRow[]

  const known = new Set(allTopics.map((topic) => topic.importKey))
  const byTopic = new Map<string, GrammarExampleRow[]>()
  for (const row of rows) {
    if (!known.has(row.topic_id)) {
      throw new Error(`A grammar example of ${row.topic_id}, which Wörter has no topic for`)
    }
    byTopic.set(row.topic_id, [...(byTopic.get(row.topic_id) ?? []), row])
  }

  const examples: PreparedExample[] = []
  const importKeys = new Set<string>()
  for (const { importKey: topic } of bundleTopics) {
    for (const row of byTopic.get(topic) ?? []) {
      const germanSentence = cleanText(row.de)
      if (!germanSentence) throw new Error(`An example of the grammar topic ${topic} has no German sentence`)
      const importKey = grammarExampleImportKey(topic, germanSentence)
      if (importKeys.has(importKey)) {
        throw new Error(`The grammar topic ${topic} has the example "${germanSentence}" twice`)
      }
      importKeys.add(importKey)
      examples.push({
        allWordsMaxBatch: row.min_batch,
        englishTranslation: cleanText(row.en),
        germanSentence,
        grammarTopic: topic,
        grammarTopics: [topic],
        importKey,
        kind: exampleKindOfSource(row.source, `an example of the grammar topic ${topic}`),
        meaningId: null,
        newsArticleUrl: null,
        newsDate: null,
        order: row.sort,
        otherWordsMaxBatch: null,
        ...readRecordingCredit(row),
        recordingUrl: cleanText(row.audio_url),
        unknownWords: null,
        word: null,
      })
    }
  }
  return examples
}

interface ExampleGrammarRow {
  example_id: number
  topic_id: string
}

/**
 * prepare: Wörter's `example_grammar` → the grammar topics found in each word
 * example (by Wörter's example id), in learning order and each once, read in
 * one query (223k rows in the snapshot). Every Wörter topic is kept, also in
 * a subset (#42): its load leaves out the topics it has not stored, so over a
 * full import the seed fixture's examples carry the labels the full import
 * gave them. A label naming a topic Wörter has no topic for stops prepare.
 */
export function readExampleGrammar(
  database: DatabaseSync,
  allTopics: readonly { importKey: string }[],
): Map<number, string[]> {
  const learningOrder = new Map(allTopics.map((topic, index) => [topic.importKey, index]))
  const rows = database
    .prepare(`SELECT example_id, topic_id FROM example_grammar`)
    .all() as unknown as ExampleGrammarRow[]

  const byExample = new Map<number, Set<string>>()
  for (const row of rows) {
    if (!learningOrder.has(row.topic_id)) {
      throw new Error(
        `An example (Wörter id ${row.example_id}) is labelled with ${row.topic_id}, which Wörter has no topic for`,
      )
    }
    const topics = byExample.get(row.example_id) ?? new Set<string>()
    topics.add(row.topic_id)
    byExample.set(row.example_id, topics)
  }
  return new Map(
    [...byExample].map(([exampleID, topics]) => [
      exampleID,
      [...topics].sort((a, b) => learningOrder.get(a)! - learningOrder.get(b)!),
    ]),
  )
}
