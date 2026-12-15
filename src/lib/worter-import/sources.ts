import type { DatabaseSync } from 'node:sqlite'

import { cleanText } from '@/lib/content'
import type { ImportedCollection } from './imported-collection'
import { isWorterOwnText, sourcePage, sourceTextReader } from './source-texts'

/**
 * An outside source of Wörter's content as the Wörter import writes it (#97,
 * ADR 0007): what the sources page credits.
 */
export interface PreparedSource {
  /** Who to credit, in Wörter's words. */
  attribution: null | string
  /** The source's key: its identity across imports (`sourceKeys`). */
  importKey: string
  /** The license in Wörter's words. */
  license: null | string
  name: string
  /** Position in Wörter's list. */
  order: number
  /** The source's page (https only). */
  url: null | string
}

interface SourceRow {
  attribution: null | string
  license: null | string
  name: null | string
  url: null | string
}

/** A date, a version or a year: what changes in a source's name when Wörter refreshes it. */
const EDITION = /\d{4}-\d{2}-\d{2}|(?<![\d.])v?\d+(?:\.\d+)+|(?<!\d)v?(?:19|20)\d{2}(?!\d)/gi

function slug(name: string): string {
  return name
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * Each source's key. Wörter's `sources` has no id, and a name often carries
 * the download's date or version, so the key is the name without them: a
 * refreshed source stays the same source. A source Wörter renames is another
 * source: the import archives the old one, so it leaves the page. Where two
 * would share a key, the later one's keeps its date or version too.
 */
function sourceKeys(names: readonly string[]): string[] {
  const taken = new Set<string>()
  return names.map((name) => {
    const full = slug(name) || 'source'
    const short = slug(name.replace(EDITION, ' ')) || full
    let key = taken.has(short) ? full : short
    for (let copy = 2; taken.has(key); copy++) key = `${full}-${copy}`
    taken.add(key)
    return key
  })
}

/**
 * prepare: Wörter's `sources` → the outside sources, in Wörter's order,
 * without the rows for Wörter's own texts. What Wörter used a source for
 * names its tables, so it stays in Wörter; Vashabid describes the use in its
 * own words. Every source, also for a subset (the seed fixture).
 */
export function readSources(database: DatabaseSync): PreparedSource[] {
  const readText = sourceTextReader(database)
  const rows = (
    database
      .prepare('SELECT name, url, license, attribution FROM sources ORDER BY rowid')
      .all() as unknown as SourceRow[]
  ).filter((row) => !isWorterOwnText(row))
  const names = rows.map((row) => {
    const name = cleanText(row.name)
    if (!name) throw new Error(`A Wörter source has no name (${cleanText(row.url) ?? 'no link'})`)
    return name
  })
  const keys = sourceKeys(names)
  return rows.map((row, index) => ({
    attribution: readText(row.attribution),
    importKey: keys[index],
    license: readText(row.license),
    name: names[index],
    order: index + 1,
    url: sourcePage(row.url),
  }))
}

type Data = Record<string, unknown>

function importedSourceFields(source: PreparedSource) {
  return {
    attribution: source.attribution,
    license: source.license,
    name: source.name,
    order: source.order,
    url: source.url,
  }
}

/** Sources take part in re-imports by their key. */
export const importedSources: ImportedCollection<PreparedSource> = {
  collection: 'sources',
  // Published as reviewed (ADR 0005).
  createData: (source) => ({
    ...importedSourceFields(source),
    _status: 'published',
    importKey: source.importKey,
    lifecycleStatus: 'active',
  }),
  importedValues: (source: Data) => ({
    attribution: source.attribution ?? null,
    license: source.license ?? null,
    name: source.name ?? null,
    order: source.order ?? null,
    url: source.url ?? null,
  }),
  title: (doc) => String(doc.name ?? ''),
  updateData: importedSourceFields,
}
