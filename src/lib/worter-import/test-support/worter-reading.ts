import { DatabaseSync } from 'node:sqlite'

/**
 * Wörter's `reading_pool` and `input_links` tables (#34), copied from the
 * Wörter snapshot's schema (`sqlite3 "file:$WORTER_SNAPSHOT?mode=ro"
 * '.schema reading_pool'`, `'.schema input_links'`), so prepare is tested
 * against the real column shapes. `createWorterDatabase` creates them empty.
 */
export const READING_TABLES = [
  `CREATE TABLE reading_pool (
  id INTEGER PRIMARY KEY, batch INTEGER NOT NULL, sort INTEGER NOT NULL, de TEXT NOT NULL, en TEXT,
  source TEXT NOT NULL, source_id INTEGER, source_url TEXT,
  audio_url TEXT, audio_license TEXT, audio_by TEXT, audio_attribution_url TEXT,
  new_words INTEGER NOT NULL, max_batch INTEGER NOT NULL, unknown INTEGER NOT NULL
)`,
  `CREATE INDEX reading_pool_batch ON reading_pool(batch, sort)`,
  `CREATE TABLE input_links (
  id TEXT PRIMARY KEY, sort INTEGER NOT NULL, name TEXT NOT NULL, publisher TEXT NOT NULL, url TEXT NOT NULL,
  cefr_min TEXT NOT NULL, cefr_max TEXT NOT NULL, level_by TEXT NOT NULL, kind TEXT NOT NULL, transcript TEXT NOT NULL,
  free INTEGER NOT NULL, account TEXT NOT NULL, maintained TEXT NOT NULL, description TEXT NOT NULL,
  license_note TEXT NOT NULL, terms_url TEXT, checked TEXT NOT NULL, from_batch INTEGER NOT NULL, until_batch INTEGER
)`,
] as const

/** A row of Wörter's `reading_pool`: one sentence to read after learning a batch. */
export interface WorterReadingRow {
  audio_attribution_url?: null | string
  audio_by?: null | string
  audio_license?: null | string
  audio_url?: null | string
  batch: number
  de: string
  en?: null | string
  id: number
  /** Default the row's batch. */
  max_batch?: number
  /** Default 1. */
  new_words?: number
  sort: number
  /** Default `tatoeba`. */
  source?: string
  source_id?: null | number
  source_url?: null | string
  /** Default 0. */
  unknown?: number
}

/** A row of Wörter's `input_links`: one source of free graded input. */
export interface WorterInputLinkRow {
  account?: string
  cefr_max?: string
  cefr_min?: string
  checked?: string
  description?: string
  free?: number
  from_batch: number
  id: string
  kind?: string
  level_by?: string
  license_note?: string
  maintained?: string
  name: string
  publisher?: string
  sort: number
  terms_url?: null | string
  transcript?: string
  until_batch?: null | number
  url?: string
}

const inputLinkDefaults = {
  account: 'none',
  cefr_max: 'A2',
  cefr_min: 'A1',
  checked: '2026-11-24',
  description: 'A graded source.',
  free: 1,
  kind: 'video',
  level_by: 'publisher',
  license_note: '© The publisher.',
  maintained: 'active',
  publisher: 'A publisher',
  terms_url: null,
  transcript: 'full',
  until_batch: null,
  url: 'https://example.org/graded',
}

function insert(database: DatabaseSync, table: string, row: Record<string, unknown>): void {
  const entries = Object.entries(row).filter(([, value]) => value !== undefined)
  database
    .prepare(
      `INSERT INTO ${table} (${entries.map(([column]) => `"${column}"`).join(', ')}) VALUES (${entries.map(() => '?').join(', ')})`,
    )
    .run(...(entries.map(([, value]) => value) as (null | number | string)[]))
}

/** Adds reading sentences and graded-input links to a tiny Wörter database. */
export function insertReadingRows(
  databasePath: string,
  { inputLinks = [], readingPool = [] }: { inputLinks?: readonly WorterInputLinkRow[]; readingPool?: readonly WorterReadingRow[] },
): void {
  const database = new DatabaseSync(databasePath)
  try {
    for (const row of readingPool) {
      insert(database, 'reading_pool', {
        max_batch: row.batch,
        new_words: 1,
        source: 'tatoeba',
        unknown: 0,
        ...row,
      })
    }
    for (const row of inputLinks) insert(database, 'input_links', { ...inputLinkDefaults, ...row })
  } finally {
    database.close()
  }
}
