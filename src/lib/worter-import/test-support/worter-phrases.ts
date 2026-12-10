import { DatabaseSync } from 'node:sqlite'

/**
 * Wörter's `phrases` and `phrase_words` tables (#26), copied from the Wörter
 * snapshot's schema (`sqlite3 "file:$WORTER_SNAPSHOT?mode=ro" '.schema
 * phrases'`, `'.schema phrase_words'`), so prepare is tested against the real
 * column shapes. `createWorterDatabase` creates them empty.
 */
export const PHRASE_TABLES = [
  `CREATE TABLE phrases (
  id INTEGER PRIMARY KEY, sort INTEGER NOT NULL, phrase TEXT NOT NULL, variants TEXT NOT NULL, english TEXT NOT NULL,
  note_de TEXT, type TEXT NOT NULL, types TEXT NOT NULL, sources TEXT NOT NULL, tatoeba_count INTEGER NOT NULL,
  leipzig_freq INTEGER NOT NULL, leipzig_unit TEXT, match TEXT NOT NULL, example_source TEXT, example_id INTEGER,
  example_de TEXT, example_en TEXT, usage TEXT NOT NULL
)`,
  `CREATE TABLE phrase_words (
  phrase_id INTEGER NOT NULL REFERENCES phrases(id), word_id INTEGER NOT NULL REFERENCES words(id),
  headword INTEGER NOT NULL, PRIMARY KEY (phrase_id, word_id)
)`,
  `CREATE INDEX phrase_words_word ON phrase_words(word_id)`,
] as const

/** A row of Wörter's `phrases`; JSON lists as Wörter stores them (`'["…"]'`). */
export interface WorterPhraseRow {
  /** Default `[]`. */
  english?: string
  example_de?: null | string
  example_en?: null | string
  example_id?: null | number
  example_source?: null | string
  id: number
  /** Default 0. */
  leipzig_freq?: number
  leipzig_unit?: null | string
  /** Default `window`. */
  match?: string
  note_de?: null | string
  phrase: string
  sort: number
  /** Default `["wiktionary-de"]`. */
  sources?: string
  /** Default 0. */
  tatoeba_count?: number
  /** Default `expression`. */
  type?: string
  /** Default `["<type>"]`. */
  types?: string
  /** Default `[]`. */
  usage?: string
  /** Default `[]`. */
  variants?: string
}

/** A row of Wörter's `phrase_words`: a word the phrase contains. */
export interface WorterPhraseWordRow {
  /** Default 0. */
  headword?: number
  phrase_id: number
  word_id: number
}

function insert(database: DatabaseSync, table: string, row: Record<string, unknown>): void {
  const entries = Object.entries(row).filter(([, value]) => value !== undefined)
  database
    .prepare(
      `INSERT INTO ${table} (${entries.map(([column]) => `"${column}"`).join(', ')}) VALUES (${entries.map(() => '?').join(', ')})`,
    )
    .run(...(entries.map(([, value]) => value) as (null | number | string)[]))
}

/** Adds phrases and the words they contain to a tiny Wörter database. */
export function insertPhraseRows(
  databasePath: string,
  { phraseWords = [], phrases = [] }: { phraseWords?: readonly WorterPhraseWordRow[]; phrases?: readonly WorterPhraseRow[] },
): void {
  const database = new DatabaseSync(databasePath)
  try {
    for (const row of phrases) {
      const type = row.type ?? 'expression'
      insert(database, 'phrases', {
        english: '[]',
        leipzig_freq: 0,
        match: 'window',
        sources: '["wiktionary-de"]',
        tatoeba_count: 0,
        type,
        types: `["${type}"]`,
        usage: '[]',
        variants: '[]',
        ...row,
      })
    }
    for (const row of phraseWords) insert(database, 'phrase_words', { headword: 0, ...row })
  } finally {
    database.close()
  }
}
