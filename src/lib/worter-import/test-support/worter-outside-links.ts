import { DatabaseSync } from 'node:sqlite'

/**
 * Wörter's `link_templates` table (#28), copied from the Wörter snapshot's
 * schema (`sqlite3 "file:$WORTER_SNAPSHOT?mode=ro" '.schema link_templates'`).
 * `createWorterDatabase` creates it empty; `insertLinkTemplates` fills it.
 */
export const LINK_TEMPLATES_TABLE =
  'CREATE TABLE link_templates (name TEXT PRIMARY KEY, kind TEXT NOT NULL, url_pattern TEXT NOT NULL, license TEXT, note TEXT)'

/** A row of Wörter's `link_templates`: one outside link template. */
export interface WorterLinkTemplateRow {
  kind: string
  license?: null | string
  name: string
  note?: null | string
  url_pattern: string
}

/** Inserts the rows in the given order (Wörter's own order is the table's). */
export function insertLinkTemplates(databasePath: string, rows: readonly WorterLinkTemplateRow[]): void {
  const database = new DatabaseSync(databasePath)
  try {
    const insert = database.prepare(
      'INSERT INTO link_templates (name, kind, url_pattern, license, note) VALUES (:name, :kind, :url_pattern, :license, :note)',
    )
    for (const row of rows) insert.run({ license: null, note: null, ...row })
  } finally {
    database.close()
  }
}
