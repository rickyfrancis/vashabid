import { DatabaseSync } from 'node:sqlite'

/**
 * Wörter's `grammar_examples` and `example_grammar` tables, copied from the
 * Wörter snapshot's schema (`sqlite3 worter.db '.schema grammar_examples'`,
 * `'.schema example_grammar'`), so prepare is tested against the real column
 * shapes. `createWorterDatabase` creates them empty.
 */
export const GRAMMAR_EXAMPLE_TABLES = [
  `CREATE TABLE grammar_examples (
  topic_id TEXT NOT NULL REFERENCES grammar_topics(id), sort INTEGER NOT NULL, de TEXT NOT NULL, en TEXT,
  source TEXT NOT NULL, source_id INTEGER, min_batch INTEGER,
  audio_url TEXT, audio_license TEXT, audio_by TEXT, audio_attribution_url TEXT
)`,
  `CREATE TABLE example_grammar (
  example_id INTEGER NOT NULL REFERENCES examples(id), topic_id TEXT NOT NULL REFERENCES grammar_topics(id)
)`,
] as const

/** A row of Wörter's `grammar_examples`: one example sentence of a grammar topic. */
export interface WorterGrammarExampleRow {
  audio_attribution_url?: null | string
  audio_by?: null | string
  audio_license?: null | string
  audio_url?: null | string
  de: string
  en?: null | string
  min_batch?: null | number
  sort: number
  /** Default `tatoeba`. */
  source?: string
  source_id?: null | number
  topic_id: string
}

/** A row of Wörter's `example_grammar`: a grammar topic found in a word's example. */
export interface WorterExampleGrammarRow {
  example_id: number
  topic_id: string
}

/**
 * Adds grammar examples and the grammar topics of word examples to a tiny
 * Wörter database. Foreign keys are off, so a test can name a topic or an
 * example Wörter doesn't have.
 */
export function insertGrammarExamples(
  databasePath: string,
  examples: readonly WorterGrammarExampleRow[],
  exampleGrammar: readonly WorterExampleGrammarRow[] = [],
): void {
  const database = new DatabaseSync(databasePath, { enableForeignKeyConstraints: false })
  const insertExample = database.prepare(
    `INSERT INTO grammar_examples (topic_id, sort, de, en, source, source_id, min_batch, audio_url, audio_license, audio_by, audio_attribution_url)
     VALUES (:topic_id, :sort, :de, :en, :source, :source_id, :min_batch, :audio_url, :audio_license, :audio_by, :audio_attribution_url)`,
  )
  for (const example of examples) {
    insertExample.run({
      audio_attribution_url: example.audio_attribution_url ?? null,
      audio_by: example.audio_by ?? null,
      audio_license: example.audio_license ?? null,
      audio_url: example.audio_url ?? null,
      de: example.de,
      en: example.en ?? null,
      min_batch: example.min_batch ?? null,
      sort: example.sort,
      source: example.source ?? 'tatoeba',
      source_id: example.source_id ?? null,
      topic_id: example.topic_id,
    })
  }
  const insertLabel = database.prepare(
    `INSERT INTO example_grammar (example_id, topic_id) VALUES (:example_id, :topic_id)`,
  )
  for (const label of exampleGrammar) insertLabel.run({ ...label })
  database.close()
}
