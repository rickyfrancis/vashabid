import type { CollectionSlug, Payload } from 'payload'

import type { BundleCollection } from './bundle'
import { WORTER_IMPORT_CONTEXT } from './context'
import { fingerprintOf, isEdited, type ImportedCollection } from './imported-collection'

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

/** A link to an imported document, as a polymorphic relationship stores it. */
export interface ImportedDocumentLink {
  relationTo: BundleCollection
  value: number
}

/** An import conflict as the import run lists it. */
export interface ConflictEntry {
  collection: BundleCollection
  /** The import conflict document holding the incoming values. */
  conflict: number
  document: ImportedDocumentLink
  importKey: string
  title: string
}

/** A document the import archived, as the import run lists it. */
export interface ArchivedEntry {
  collection: BundleCollection
  document: ImportedDocumentLink
  /** Archived edited documents are marked, so an operator notices them. */
  edited: boolean
  importKey: string
  title: string
}

export interface CollectionLoadResult {
  archived: ArchivedEntry[]
  conflicts: ConflictEntry[]
  counts: CollectionCounts
  /** Import key → Payload id of every document the bundle has. */
  ids: Map<string, number>
}

export interface LoadCollectionOptions {
  /** The Wörter version of the bundle, stored on the conflicts it raises. */
  worterVersion: string
}

/** Every write of the import carries the import's request context flag. */
export const importWrite = {
  context: { [WORTER_IMPORT_CONTEXT]: true },
  overrideAccess: true,
} as const

interface StoredImportedDoc extends Data {
  _status?: null | string
  archivedByImport?: boolean | null
  lifecycleStatus?: null | string
  id: number
  importFingerprint?: null | string
  importKey: string
  openImportConflict?: boolean | null
}

interface StoredConflict {
  id: number
  importKey: string
  incomingFingerprint: string
}

/** Open import conflicts of a collection, by import key. */
async function openConflicts(
  payload: Payload,
  collection: BundleCollection,
): Promise<Map<string, StoredConflict>> {
  const result = await payload.find({
    collection: 'import-conflicts',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    where: { and: [{ collection: { equals: collection } }, { status: { equals: 'open' } }] },
  })
  return new Map(
    (result.docs as unknown as StoredConflict[]).map((conflict) => [conflict.importKey, conflict]),
  )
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
 * collection:
 * - new → created and published;
 * - unedited and changed → updated, with a version row and a fresh fingerprint;
 * - unedited and unchanged → untouched (no write);
 * - edited and changed by Wörter → an import conflict: the document is left as
 *   it is and the incoming values are kept on the conflict;
 * - edited and unchanged → untouched;
 * - missing from the bundle → archived (see `archiveMissing`);
 * - archived by an earlier import and back in the bundle → restored to active,
 *   then the same rules.
 * An open conflict that no longer applies (the document is unedited again,
 * Wörter went back to the values last imported, or dropped the document) is
 * withdrawn.
 */
export async function loadImportedCollection<TRow extends { importKey: string }>(
  payload: Payload,
  rules: ImportedCollection<TRow>,
  rows: readonly TRow[],
  { worterVersion }: LoadCollectionOptions,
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
  const conflicts: ConflictEntry[] = []
  const stored = await storedImportedDocs(payload, rules.collection)
  const open = await openConflicts(payload, rules.collection)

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
    const incomingData = rules.updateData(row)
    const incomingFingerprint = fingerprintOf(rules, incomingData)
    // A document imported before fingerprints existed: if it still matches
    // Wörter it gets its fingerprint; if not, nobody can tell whether an
    // editor or Wörter changed it, so it counts as edited.
    const legacy = !doc.importFingerprint
    const legacyMatches = legacy && fingerprintOf(rules, doc) === incomingFingerprint
    const edited = legacy ? !legacyMatches || doc._status === 'draft' : isEdited(rules, doc)
    const changed = legacy ? !legacyMatches : incomingFingerprint !== doc.importFingerprint
    const openConflict = open.get(row.importKey)
    const document: ImportedDocumentLink = { relationTo: rules.collection, value: doc.id }
    // What the import writes on the document; nothing when it stays empty.
    const write: Data =
      doc.archivedByImport === true ? { archivedByImport: false, lifecycleStatus: 'active' } : {}
    if (legacy && !edited) {
      Object.assign(write, {
        archivedByImport: false,
        edited: false,
        importFingerprint: incomingFingerprint,
        openImportConflict: false,
      })
    }

    if (edited && changed) {
      const conflict = await recordConflict(payload, openConflict, {
        collection: rules.collection,
        document,
        importKey: row.importKey,
        incomingFingerprint,
        incomingValues: incomingData,
        status: 'open',
        title: rules.title(doc),
        worterVersion,
      })
      if (doc.openImportConflict !== true) write.openImportConflict = true
      conflicts.push({
        collection: rules.collection,
        conflict,
        document,
        importKey: row.importKey,
        title: rules.title(doc),
      })
      counts.conflicts += 1
    } else {
      if (!edited && changed) {
        Object.assign(write, incomingData, { edited: false, importFingerprint: incomingFingerprint })
      }
      if (openConflict) {
        await withdrawConflict(payload, openConflict)
        write.openImportConflict = false
      }
      if (!edited && changed) counts.updated += 1
      else if (doc.archivedByImport === true) counts.updated += 1
      else counts.untouched += 1
    }

    if (Object.keys(write).length > 0) {
      await payload.update({
        ...importWrite,
        collection,
        data: write as never,
        depth: 0,
        // An unedited document has no draft. An edited one's unpublished
        // draft stays a draft: the import's bookkeeping goes onto it.
        draft: doc._status === 'draft',
        id: doc.id,
      })
    }
  }

  const archived = await archiveMissing(payload, rules, stored, ids, open)
  counts.archived = archived.length

  return { archived, conflicts, counts, ids }
}

async function withdrawConflict(payload: Payload, conflict: StoredConflict): Promise<void> {
  await payload.update({
    ...importWrite,
    collection: 'import-conflicts',
    data: { status: 'withdrawn' },
    depth: 0,
    id: conflict.id,
  })
}

/**
 * Opens an import conflict, or refreshes the incoming values of the open one
 * when Wörter brings yet other values. The same incoming values write nothing,
 * so a repeat import doesn't duplicate an open conflict.
 */
async function recordConflict(
  payload: Payload,
  existing: StoredConflict | undefined,
  data: Data & { incomingFingerprint: string },
): Promise<number> {
  if (!existing) {
    const created = await payload.create({
      ...importWrite,
      collection: 'import-conflicts',
      data: data as never,
      depth: 0,
    })
    return created.id as number
  }
  if (existing.incomingFingerprint !== data.incomingFingerprint) {
    await payload.update({
      ...importWrite,
      collection: 'import-conflicts',
      data: data as never,
      depth: 0,
      id: existing.id,
    })
  }
  return existing.id
}

/**
 * Content the Wörter version no longer has is archived through the lifecycle
 * status, edited or not, never deleted, so saved words and references keep
 * working. A document already archived (by an admin or an earlier import) is
 * left as it is. Its open conflict, if any, is withdrawn.
 */
async function archiveMissing<TRow extends { importKey: string }>(
  payload: Payload,
  rules: ImportedCollection<TRow>,
  stored: Map<string, StoredImportedDoc>,
  inBundle: Map<string, number>,
  open: Map<string, StoredConflict>,
): Promise<ArchivedEntry[]> {
  const archived: ArchivedEntry[] = []
  for (const [importKey, doc] of stored) {
    if (inBundle.has(importKey) || doc.lifecycleStatus === 'archived') continue
    const edited = isEdited(rules, doc)
    const openConflict = open.get(importKey)
    if (openConflict) await withdrawConflict(payload, openConflict)
    await payload.update({
      ...importWrite,
      collection: rules.collection as CollectionSlug,
      data: {
        archivedByImport: true,
        lifecycleStatus: 'archived',
        ...(openConflict ? { openImportConflict: false } : {}),
      } as never,
      depth: 0,
      // The import never publishes an editor's draft: a document with an
      // unpublished draft is archived on the draft, published with it.
      draft: doc._status === 'draft',
      id: doc.id,
    })
    archived.push({
      collection: rules.collection,
      document: { relationTo: rules.collection, value: doc.id },
      edited,
      importKey,
      title: rules.title(doc),
    })
  }
  return archived
}
