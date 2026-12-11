import { DatabaseSync } from 'node:sqlite'

import type { Payload } from 'payload'

import {
  isOutsideLinkKind,
  urlPatternProblem,
  type OutsideLinkTemplate,
} from '@/features/outside-links/templates'
import { importWrite, type CollectionCounts } from './update-rules'

/**
 * The outside link templates global as the Wörter import prepares it: every
 * one of Wörter's `link_templates`, in Wörter's order, each shown. Load fills
 * the global with them only while it is empty; after that editors own it.
 */
export interface PreparedOutsideLinks {
  importKey: typeof OUTSIDE_LINKS_IMPORT_KEY
  templates: OutsideLinkTemplate[]
}

export const OUTSIDE_LINKS_IMPORT_KEY = 'outside-links'

interface LinkTemplateRow {
  kind: string
  license: null | string
  name: string
  note: null | string
  url_pattern: string
}

function cleanText(value: null | string): null | string {
  const trimmed = value?.trim() ?? ''
  return trimmed.length > 0 ? trimmed : null
}

function toTemplate(row: LinkTemplateRow): OutsideLinkTemplate {
  const name = row.name.trim()
  const kind = row.kind.trim()
  if (!isOutsideLinkKind(kind)) {
    throw new Error(`Unknown outside link kind "${row.kind}" of the link template ${name}`)
  }
  const urlPattern = row.url_pattern.trim()
  const problem = urlPatternProblem(urlPattern)
  if (problem) throw new Error(`The link template ${name}: ${problem}`)
  return {
    kind,
    licenseNote: cleanText(row.license),
    name,
    note: cleanText(row.note),
    shown: true,
    urlPattern,
  }
}

/**
 * prepare: Wörter's `link_templates` → the outside link templates, in the
 * table's order. Every template, also for a subset (the seed fixture).
 */
export function prepareOutsideLinks(databasePath: string): PreparedOutsideLinks {
  const database = new DatabaseSync(databasePath, { readOnly: true })
  try {
    const rows = database
      .prepare('SELECT name, kind, url_pattern, license, note FROM link_templates ORDER BY rowid')
      .all() as unknown as LinkTemplateRow[]
    return { importKey: OUTSIDE_LINKS_IMPORT_KEY, templates: rows.map(toTemplate) }
  } finally {
    database.close()
  }
}

const emptyCounts = (): CollectionCounts => ({
  archived: 0,
  conflicts: 0,
  created: 0,
  inBundle: 1,
  untouched: 0,
  updated: 0,
})

/**
 * load: fills the outside link templates global with Wörter's templates only
 * while it holds none (counted created). Once filled, editors own it: no
 * fingerprint, no update rules, no conflicts; a later import leaves it as it
 * is (counted untouched).
 */
export async function loadOutsideLinks(
  payload: Payload,
  doc: PreparedOutsideLinks,
): Promise<{ counts: CollectionCounts; loaded: number }> {
  const counts = emptyCounts()
  const storedTemplates = async () => {
    const stored = (await payload.findGlobal({ depth: 0, overrideAccess: true, slug: 'outside-links' })) as {
      templates?: null | unknown[]
    }
    return stored.templates ?? []
  }

  if ((await storedTemplates()).length > 0 || doc.templates.length === 0) {
    counts.untouched = 1
    return { counts, loaded: 1 }
  }

  await payload.updateGlobal({
    ...importWrite,
    data: { templates: doc.templates.map((template) => ({ ...template })) },
    depth: 0,
    slug: 'outside-links',
  })
  // The count check: every template is stored.
  const stored = (await storedTemplates()).length
  if (stored !== doc.templates.length) {
    throw new Error(`Count check failed for outside-links: ${doc.templates.length} templates in the bundle, ${stored} stored`)
  }
  counts.created = 1
  return { counts, loaded: 1 }
}
