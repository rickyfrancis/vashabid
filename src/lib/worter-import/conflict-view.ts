import type { CollectionSlug, GlobalSlug, Payload } from 'payload'

import { conflictChanges, type ConflictChange } from './conflict-changes'
import { importedGlobalRules, isConflictedGlobal, rulesOf, type ConflictedGlobal } from './imported-rules'
import { hasExam, importSourceOf, type ImportedCollectionSlug, type ImportedTarget } from './imported-slugs'

type Data = Record<string, unknown>

/** An import conflict as the admin shows it: on its document's form and on its own page. */
export interface ConflictView {
  /** The fields Wörter would change, while the conflict is open; none once closed. */
  changes: ConflictChange[]
  conflictID: number
  /** The conflicted document (or global) in the admin. */
  document: { adminURL: string; label: string } | null
  /** The fingerprint of the incoming values shown: an action answers these and no newer ones. */
  incomingFingerprint: string
  /** When the import raised (or last refreshed) the conflict. */
  raisedAt: null | string
  resolvedAt: null | string
  resolvedBy: null | number
  /** What brings the values: Wörter, or the exam bundle. */
  source: ReturnType<typeof importSourceOf>
  status: string
  title: string
  worterVersion: string
}

interface StoredConflict extends Data {
  collection: ImportedTarget
  document?: { relationTo: ImportedCollectionSlug; value: Data | number } | null
  id: number
  importKey: string
  incomingFingerprint: string
  incomingValues: Data
  resolvedAt?: null | string
  resolvedBy?: Data | null | number
  status: string
  title: string
  updatedAt?: null | string
  worterVersion: string
}

function relationID(value: unknown): null | number {
  if (typeof value === 'number') return value
  if (value !== null && typeof value === 'object') return relationID((value as Data).id)
  return null
}

/** "grammar-topics" → "Grammar topics". */
function collectionLabel(collection: string): string {
  const words = collection.replace(/-/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

async function latest(payload: Payload, collection: ImportedCollectionSlug, id: number): Promise<Data | undefined> {
  const { docs } = await payload.find({
    collection: collection as CollectionSlug,
    depth: 0,
    draft: true,
    limit: 1,
    overrideAccess: true,
    where: { id: { equals: id } },
  })
  return docs[0] as unknown as Data | undefined
}

/** The imported fields of the conflicted document (or global) as it is now, else null. */
async function currentValues(payload: Payload, conflict: StoredConflict): Promise<Data | null> {
  if (isConflictedGlobal(conflict.collection)) {
    const stored = await payload.findGlobal({ depth: 0, overrideAccess: true, slug: conflict.collection as GlobalSlug })
    return importedGlobalRules[conflict.collection].importedValues(stored as unknown as Data)
  }
  const id = relationID(conflict.document?.value)
  const doc = id === null ? undefined : await latest(payload, conflict.collection as ImportedCollectionSlug, id)
  return doc ? rulesOf(conflict.collection as ImportedCollectionSlug).importedValues(doc) : null
}

function incomingValues(conflict: StoredConflict): Data {
  return isConflictedGlobal(conflict.collection)
    ? importedGlobalRules[conflict.collection].importedValues(conflict.incomingValues)
    : rulesOf(conflict.collection as ImportedCollectionSlug).importedValues(conflict.incomingValues)
}

function documentLink(conflict: StoredConflict): ConflictView['document'] {
  if (isConflictedGlobal(conflict.collection)) {
    return {
      adminURL: `/admin/globals/${conflict.collection}`,
      label: importedGlobalRules[conflict.collection].title,
    }
  }
  const id = relationID(conflict.document?.value)
  return id === null
    ? null
    : { adminURL: `/admin/collections/${conflict.collection}/${id}`, label: collectionLabel(conflict.collection) }
}

async function toView(payload: Payload, conflict: StoredConflict): Promise<ConflictView> {
  const open = conflict.status === 'open'
  const current = open ? await currentValues(payload, conflict) : null
  return {
    changes: current ? conflictChanges(current, incomingValues(conflict)) : [],
    conflictID: conflict.id,
    document: documentLink(conflict),
    incomingFingerprint: conflict.incomingFingerprint,
    raisedAt: conflict.updatedAt ?? null,
    resolvedAt: conflict.resolvedAt ?? null,
    resolvedBy: relationID(conflict.resolvedBy),
    source: importSourceOf(conflict.collection),
    status: conflict.status,
    title: conflict.title,
    worterVersion: conflict.worterVersion,
  }
}

async function findOpenConflict(payload: Payload, collection: ImportedTarget, importKey: string, documentID?: number) {
  const { docs } = await payload.find({
    collection: 'import-conflicts',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    where: {
      and: [
        { collection: { equals: collection } },
        { importKey: { equals: importKey } },
        { status: { equals: 'open' } },
        ...(hasExam(collection) && documentID !== undefined ? [{ document: { equals: { relationTo: collection, value: documentID } } }] : []),
      ],
    },
  })
  return docs[0] as unknown as StoredConflict | undefined
}

/** The open import conflict of a stored document, for its edit form; null when it has none. */
export async function openConflictOfDocument(
  payload: Payload,
  collection: ImportedCollectionSlug,
  id: number | string,
): Promise<ConflictView | null> {
  const doc = await latest(payload, collection, Number(id))
  const importKey = typeof doc?.importKey === 'string' ? doc.importKey : null
  if (!importKey) return null
  const conflict = await findOpenConflict(payload, collection, importKey, Number(id))
  return conflict ? toView(payload, conflict) : null
}

/** The open import conflict of an imported global, for its page; null when it has none. */
export async function openConflictOfGlobal(payload: Payload, global: ConflictedGlobal): Promise<ConflictView | null> {
  const conflict = await findOpenConflict(payload, global, global)
  return conflict ? toView(payload, conflict) : null
}

/** An import conflict by id, for its own page in the Import Conflicts list. */
export async function conflictView(payload: Payload, id: number | string): Promise<ConflictView | null> {
  const { docs } = await payload.find({
    collection: 'import-conflicts',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    where: { id: { equals: Number(id) } },
  })
  const conflict = docs[0] as unknown as StoredConflict | undefined
  return conflict ? toView(payload, conflict) : null
}
