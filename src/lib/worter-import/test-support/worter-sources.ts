import { DatabaseSync } from 'node:sqlite'

/**
 * Wörter's `sources` table (#97), copied from the Wörter snapshot's schema
 * (`sqlite3 "file:$WORTER_SNAPSHOT?mode=ro" '.schema sources'`). It has no
 * id. `createWorterDatabase` creates it empty.
 */
export const SOURCES_TABLE =
  'CREATE TABLE sources (name TEXT, url TEXT, license TEXT, attribution TEXT, used_for TEXT)'

export interface WorterSourceRow {
  attribution?: null | string
  license?: null | string
  name: string
  url?: null | string
  used_for?: null | string
}

/** Adds sources to a tiny Wörter database, in the order given. */
export function insertSources(databasePath: string, sources: readonly WorterSourceRow[]): void {
  const database = new DatabaseSync(databasePath)
  try {
    const insert = database.prepare(
      'INSERT INTO sources (name, url, license, attribution, used_for) VALUES (?, ?, ?, ?, ?)',
    )
    for (const row of sources) {
      insert.run(row.name, row.url ?? null, row.license ?? null, row.attribution ?? null, row.used_for ?? null)
    }
  } finally {
    database.close()
  }
}
