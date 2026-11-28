import type { CollectionSlug, Payload } from 'payload'

import type { BundleCollection } from './bundle'
import { WORTER_IMPORT_CONTEXT } from './context'
import { fingerprintOf, type ImportedCollection } from './imported-collection'

type Data = Record<string, unknown>

/** What one import run did to one collection. */
export interface CollectionCounts {
  archived: number
  conflicts: number
  created: number
  inBundle: number
  untouched: number
  updated: number
}

export interface CollectionLoadResult {
  counts: CollectionCounts
  /** Import key → Payload id of every document the bundle has. */
  ids: Map<string, number>
}

/** Every write of the import carries the import's request context flag. */
export const importWrite = {
  context: { [WORTER_IMPORT_CONTEXT]: true },
  overrideAccess: true,
} as const

interface StoredImportedDoc extends Data {
  id: number
  importFingerprint?: null | string
  importKey: string
}

/**
 * The latest version of every imported document (`draft: true`), so an
 * editor's unpublished draft counts as the document's current state.
 */
async function storedImportedDocs(
  payload: Payload,
  collection: BundleCollection,
): Promise<Map<string, StoredImportedDoc>> {
  const result = await payload.find({
    collection: collection as CollectionSlug,
    depth: 0,
    draft: true,
    overrideAccess: true,
    pagination: false,
    where: { importKey: { exists: true } },
  })
  const docs = new Map<string, StoredImportedDoc>()
  for (const doc of result.docs as unknown as StoredImportedDoc[]) {
    if (doc.importKey) docs.set(doc.importKey, doc)
  }
  return docs
}

/**
 * The update rules of a Wörter re-import (ADR 0001), for any imported
 * collection: new → created and published; unedited and changed → updated,
 * with a version row; unedited and unchanged → untouched.
 */
export async function loadImportedCollection<TRow extends { importKey: string }>(
  payload: Payload,
  rules: ImportedCollection<TRow>,
  rows: readonly TRow[],
): Promise<CollectionLoadResult> {
  const collection = rules.collection as CollectionSlug
  const counts: CollectionCounts = {
    archived: 0,
    conflicts: 0,
    created: 0,
    inBundle: rows.length,
    untouched: 0,
    updated: 0,
  }
  const ids = new Map<string, number>()
  const stored = await storedImportedDocs(payload, rules.collection)

  for (const row of rows) {
    const doc = stored.get(row.importKey)
    if (!doc) {
      const data = rules.createData(row)
      const created = await payload.create({
        ...importWrite,
        collection,
        data: {
          ...data,
          archivedByImport: false,
          edited: false,
          importFingerprint: fingerprintOf(rules, data),
          openImportConflict: false,
        } as never,
        depth: 0,
        draft: false,
      })
      ids.set(row.importKey, created.id as number)
      counts.created += 1
      continue
    }

    ids.set(row.importKey, doc.id)
    const storedFingerprint = doc.importFingerprint
    const incomingData = rules.updateData(row)
    const incomingFingerprint = fingerprintOf(rules, incomingData)
    const edited = fingerprintOf(rules, doc) !== storedFingerprint

    if (!edited && incomingFingerprint !== storedFingerprint) {
      await payload.update({
        ...importWrite,
        collection,
        data: {
          ...incomingData,
          edited: false,
          importFingerprint: incomingFingerprint,
        } as never,
        depth: 0,
        draft: false,
        id: doc.id,
      })
      counts.updated += 1
      continue
    }

    counts.untouched += 1
  }

  return { counts, ids }
}
