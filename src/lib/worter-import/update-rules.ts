import type { CollectionSlug, Payload } from 'payload'

import type { BundleCollection, BundleTarget } from './bundle'
import { WORTER_IMPORT_CONTEXT } from './context'
import {
  fingerprintOf,
  holdsFingerprint,
  importFingerprintOf,
  isEdited,
  isImportedWithoutFingerprint,
  titleOf,
  type ImportedCollection,
  type ImportReferences,
} from './imported-collection'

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

/**
 * Something the import did not bring in cleanly (a grammar explanation that
 * did not convert, a seed scenario link with no match), listed on the run.
 */
export interface ImportWarning {
  document: { relationTo: 'grammar-topics' | 'scenarios'; value: number }
  kind: 'explanation' | 'scenario-link'
  message: string
  title: string
}

export interface CollectionLoadResult {
  archived: ArchivedEntry[]
  conflicts: ConflictEntry[]
  counts: CollectionCounts
  /** Import key → Payload id of every document the bundle has. */
  ids: Map<string, number>
  warnings?: ImportWarning[]
}

export interface LoadCollectionOptions {
  /**
   * Archive the stored documents the bundle doesn't have. Off for a subset
   * of Wörter (the seed fixture); a real Wörter import archives.
   */
  archiveMissing?: boolean
  /**
   * Filled with import key → Payload id as the rows are loaded, so a row can
   * link to a document of the same collection loaded before it.
   */
  ids?: Map<string, number>
  /** The collections loaded before this one, for relations. */
  importKeyIDs: ImportReferences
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
  importFingerprintFields?: null | string[]
  importKey: string
  openImportConflict?: boolean | null
}

export interface StoredConflict {
  id: number
  importKey: string
  incomingFingerprint: string
}

/** Open import conflicts of a collection (or global), by import key. */
export async function openConflicts(
  payload: Payload,
  collection: BundleTarget,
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

/** How many stored documents the import reads in full at once. */
const STORED_DOCS_PAGE = 250

/** What the import keeps of every stored document for the whole run. */
type StoredIndexEntry = Pick<StoredImportedDoc, 'id' | 'importKey' | 'lifecycleStatus'>

/**
 * Every imported document's id, import key and lifecycle status (latest
 * version, `draft: true`): enough to find a bundle row's document and to
 * archive the ones Wörter dropped. The documents themselves are read a page
 * at a time (`storedImportedDocs`): over the whole vocabulary they would not
 * fit in memory at once.
 */
async function storedImportedIndex(
  payload: Payload,
  collection: BundleCollection,
): Promise<Map<string, StoredIndexEntry>> {
  const result = await payload.find({
    collection: collection as CollectionSlug,
    depth: 0,
    draft: true,
    overrideAccess: true,
    pagination: false,
    select: { importKey: true, lifecycleStatus: true },
    where: { importKey: { exists: true } },
  })
  const index = new Map<string, StoredIndexEntry>()
  for (const doc of result.docs as unknown as StoredIndexEntry[]) {
    if (doc.importKey) index.set(doc.importKey, doc)
  }
  return index
}

/**
 * The latest version (`draft: true`) of the imported documents with these
 * import keys, so an editor's unpublished draft counts as the document's
 * current state. The collection's derived fields are left out: the rules
 * never read them.
 */
async function storedImportedDocs(
  payload: Payload,
  collection: BundleCollection,
  importKeys: readonly string[],
  derivedFields: readonly string[] = [],
): Promise<Map<string, StoredImportedDoc>> {
  const docs = new Map<string, StoredImportedDoc>()
  if (importKeys.length === 0) return docs
  const result = await payload.find({
    collection: collection as CollectionSlug,
    depth: 0,
    draft: true,
    overrideAccess: true,
    pagination: false,
    ...(derivedFields.length > 0
      ? { select: Object.fromEntries(derivedFields.map((field) => [field, false])) }
      : {}),
    where: { importKey: { in: [...importKeys] } },
  })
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
  {
    archiveMissing: archiving = true,
    ids = new Map<string, number>(),
    importKeyIDs,
    worterVersion,
  }: LoadCollectionOptions,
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
  const conflicts: ConflictEntry[] = []
  const stored = await storedImportedIndex(payload, rules.collection)
  const open = await openConflicts(payload, rules.collection)

  for (let start = 0; start < rows.length; start += STORED_DOCS_PAGE) {
    const page = rows.slice(start, start + STORED_DOCS_PAGE)
    const pageDocs = await storedImportedDocs(
      payload,
      rules.collection,
      page.map((row) => row.importKey).filter((importKey) => stored.has(importKey)),
      rules.derivedFields,
    )
    for (const row of page) {
    const doc = pageDocs.get(row.importKey)
    if (!doc) {
      const data = rules.createData(row, importKeyIDs)
      const created = await payload.create({
        ...importWrite,
        collection,
        data: {
          ...data,
          archivedByImport: false,
          edited: false,
          ...importFingerprintOf(rules, data),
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
    const incoming = incomingOf(rules, rules.updateData(row, importKeyIDs))
    const openConflict = open.get(row.importKey)

    let current: StoredImportedDoc | undefined = doc
    let decision = decide(rules, doc, incoming, openConflict)
    if (Object.keys(decision.write).length > 0) {
      // Check then write on a fresh copy: an editor may have saved (or saved
      // a draft) since the import read the collection.
      current = await latestVersion(payload, collection, doc.id)
      decision = current ? decide(rules, current, incoming, openConflict) : untouched
    }

    if (current && decision.outcome === 'conflict') {
      const document: ImportedDocumentLink = { relationTo: rules.collection, value: doc.id }
      const title = titleOf(rules, current)
      const conflict = await recordConflict(payload, openConflict, {
        collection: rules.collection,
        document,
        importKey: row.importKey,
        incomingFingerprint: incoming.importFingerprint,
        incomingValues: incoming.data,
        status: 'open',
        title,
        worterVersion,
      })
      conflicts.push({ collection: rules.collection, conflict, document, importKey: row.importKey, title })
    }
    if (decision.withdraw && openConflict) await withdrawConflict(payload, openConflict)
    if (current && Object.keys(decision.write).length > 0) {
      await payload.update({
        ...importWrite,
        collection,
        data: decision.write as never,
        depth: 0,
        // An unedited document has no draft. An edited one's unpublished
        // draft stays a draft: the import's bookkeeping goes onto it.
        draft: current._status === 'draft',
        id: doc.id,
      })
    }
    counts[decision.outcome === 'conflict' ? 'conflicts' : decision.outcome] += 1
    }
  }

  const archived = archiving ? await archiveMissing(payload, rules, stored, ids, open) : []
  counts.archived = archived.length

  return { archived, conflicts, counts, ids }
}

/** Wörter's values for one document, as the import would write them. */
export interface Incoming {
  data: Data
  /** The incoming values' fingerprint and the fields it covers. */
  importFingerprint: string
  importFingerprintFields: string[]
}

export function incomingOf<TRow extends { importKey: string }>(
  rules: ImportedCollection<TRow>,
  data: Data,
): Incoming {
  return { data, ...importFingerprintOf(rules, data) }
}

/**
 * What the import writes on an unedited document Wörter changed: the incoming
 * values, unedited, with their fingerprint. "Take Wörter's version" writes
 * the same, so the document is as a fresh import would leave it.
 */
export function incomingWrite(incoming: Incoming): Data {
  return {
    ...incoming.data,
    edited: false,
    importFingerprint: incoming.importFingerprint,
    importFingerprintFields: incoming.importFingerprintFields,
  }
}

/** What the rules decide for one stored document that is in the bundle. */
interface Decision {
  outcome: 'conflict' | 'untouched' | 'updated'
  /** Withdraw the document's open conflict: it no longer applies. */
  withdraw: boolean
  /** What the import writes on the document; nothing when empty. */
  write: Data
}

const untouched: Decision = { outcome: 'untouched', withdraw: false, write: {} }

/**
 * The update rules for one document, from its latest version and the
 * incoming values. Pure, so the loader can decide on its snapshot and decide
 * again on a fresh copy right before it writes.
 */
function decide<TRow extends { importKey: string }>(
  rules: ImportedCollection<TRow>,
  doc: StoredImportedDoc,
  incoming: Incoming,
  openConflict: StoredConflict | undefined,
): Decision {
  // A document imported before fingerprints counts as edited, unless it still
  // matches Wörter: then it gets its fingerprint.
  const legacy = isImportedWithoutFingerprint(doc)
  const current = fingerprintOf(rules, doc)
  const adoptable = legacy && doc._status !== 'draft' && current === incoming.importFingerprint
  const edited = !adoptable && isEdited(rules, doc)
  // Changed: Wörter's values are not the ones the fingerprint was taken of,
  // over the fields it covers. A field the import added since, which Wörter
  // leaves empty, changes nothing.
  const changed = legacy
    ? current !== incoming.importFingerprint
    : !holdsFingerprint(rules, incoming.data, doc)
  const fingerprint = {
    importFingerprint: incoming.importFingerprint,
    importFingerprintFields: incoming.importFingerprintFields,
  }
  const restoring = doc.archivedByImport === true
  const write: Data = restoring ? { archivedByImport: false, lifecycleStatus: 'active' } : {}
  if (adoptable) {
    Object.assign(write, {
      archivedByImport: false,
      edited: false,
      ...fingerprint,
      openImportConflict: false,
    })
  }

  if (edited && changed) {
    if (doc.openImportConflict !== true) write.openImportConflict = true
    return { outcome: 'conflict', withdraw: false, write }
  }
  if (!edited && changed) {
    Object.assign(write, incomingWrite(incoming))
  }
  const withdraw = openConflict !== undefined
  if (withdraw) write.openImportConflict = false
  return { outcome: (!edited && changed) || restoring ? 'updated' : 'untouched', withdraw, write }
}

/** A document's latest version (an unpublished draft included), read afresh. */
async function latestVersion(
  payload: Payload,
  collection: CollectionSlug,
  id: number,
): Promise<StoredImportedDoc | undefined> {
  const result = await payload.find({
    collection,
    depth: 0,
    draft: true,
    limit: 1,
    overrideAccess: true,
    where: { id: { equals: id } },
  })
  return result.docs[0] as unknown as StoredImportedDoc | undefined
}

export async function withdrawConflict(payload: Payload, conflict: StoredConflict): Promise<void> {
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
export async function recordConflict(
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
 * left as it is. An open conflict on a dropped document is withdrawn either
 * way. Each write is decided again on a fresh copy of the document.
 */
async function archiveMissing<TRow extends { importKey: string }>(
  payload: Payload,
  rules: ImportedCollection<TRow>,
  stored: Map<string, StoredIndexEntry>,
  inBundle: Map<string, number>,
  open: Map<string, StoredConflict>,
): Promise<ArchivedEntry[]> {
  const collection = rules.collection as CollectionSlug
  const archived: ArchivedEntry[] = []
  for (const [importKey, snapshot] of stored) {
    if (inBundle.has(importKey)) continue
    const openConflict = open.get(importKey)
    if (snapshot.lifecycleStatus === 'archived' && !openConflict) continue

    const doc = await latestVersion(payload, collection, snapshot.id)
    if (!doc) continue
    if (openConflict) await withdrawConflict(payload, openConflict)
    const archiving = doc.lifecycleStatus !== 'archived'
    const write: Data = {
      ...(archiving ? { archivedByImport: true, lifecycleStatus: 'archived' } : {}),
      ...(doc.openImportConflict === true ? { openImportConflict: false } : {}),
    }
    if (Object.keys(write).length > 0) {
      await payload.update({
        ...importWrite,
        collection,
        data: write as never,
        depth: 0,
        // The import never publishes an editor's draft: a document with an
        // unpublished draft is archived on the draft, published with it.
        draft: doc._status === 'draft',
        id: doc.id,
      })
    }
    if (archiving) {
      archived.push({
        collection: rules.collection,
        document: { relationTo: rules.collection, value: doc.id },
        edited: isEdited(rules, doc),
        importKey,
        title: titleOf(rules, doc),
      })
    }
  }
  return archived
}
