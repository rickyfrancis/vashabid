import type { CollectionSlug, Payload, PayloadRequest } from 'payload'

import { getActivePayloadUser } from '../payload/access/values'
import { globalIncoming, globalIncomingWrite } from './imported-global'
import { documentLockKey, lockDocument, lockImportConflict, transactionOf } from './conflict-lock'
import { importedGlobalRules, isConflictedGlobal, rulesOf, type ConflictedGlobal } from './imported-rules'
import { importSourceOf, type ImportedCollectionSlug, type ImportedTarget } from './imported-slugs'
import { importWrite, incomingOf, incomingWrite } from './update-rules'

type Data = Record<string, unknown>

/** "Take Wörter's version" or "keep mine". */
export type ConflictAction = 'keep' | 'take'

export const conflictActions = ['take', 'keep'] as const satisfies readonly ConflictAction[]

/** Why an action was refused, with the HTTP status the endpoint answers. */
export class ConflictActionError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 403 | 404 | 409,
  ) {
    super(message)
    this.name = 'ConflictActionError'
  }
}

export interface ResolveConflictOptions {
  action: ConflictAction
  /** The import conflict's id. */
  conflict: number | string
  /**
   * The fingerprint of the incoming values the editor was shown: the action
   * answers those values only. An import that replaced them meanwhile (on
   * the same conflict) makes the action refused, never applied unseen.
   */
  incomingFingerprint: string
  now?: () => Date
  /**
   * The request the action runs in: its transaction holds every write, so
   * the document and the conflict change together or not at all.
   */
  req?: Partial<PayloadRequest>
  /** Who takes the action: an active editor or admin. */
  user: unknown
}

interface StoredConflict extends Data {
  collection: ImportedTarget
  document: { relationTo: ImportedCollectionSlug; value: number | Data } | null
  id: number
  incomingFingerprint: string
  incomingValues: Data
  status: string
  title: string
}

interface StoredDoc extends Data {
  _status?: null | string
  id: number
}

const statusFor: Record<ConflictAction, 'kept' | 'taken'> = { keep: 'kept', take: 'taken' }

function documentID(link: StoredConflict['document']): null | number {
  if (!link) return null
  const value = link.value
  if (typeof value === 'number') return value
  return typeof value?.id === 'number' ? value.id : null
}

async function findOne<T>(
  payload: Payload,
  collection: CollectionSlug,
  id: number | string,
  req: ResolveConflictOptions['req'],
  draft = false,
): Promise<T | undefined> {
  const { docs } = await payload.find({
    collection,
    depth: 0,
    draft,
    limit: 1,
    overrideAccess: true,
    req,
    where: { id: { equals: id } },
  })
  return docs[0] as T | undefined
}

/**
 * The conflict actions on an open import conflict (ADR 0001):
 * - take: the document gets Wörter's incoming values exactly as the import
 *   writes them on an unedited document (a new version, so the editor's
 *   version stays in the history), with their fingerprint; it is no longer
 *   edited;
 * - keep: the document stays as the editor has it, still edited, and records
 *   the incoming fingerprint as the one it has answered, so the same Wörter
 *   values are untouched next time and only a later change raises a new
 *   conflict.
 * Either way the flag is cleared and the conflict closed with who and when.
 * A document with an unpublished draft gets the write on its draft, as the
 * import's own writes: nothing is published for the editor. Only active
 * editors and admins may act; a conflict no longer open, or whose incoming
 * values are not the ones the editor saw, is refused. On Postgres the
 * conflict's row is locked first, in the request's transaction, so two
 * actions on one conflict run one after the other and the second sees the
 * first's outcome.
 */
export async function resolveImportConflict(
  payload: Payload,
  { action, conflict: conflictID, incomingFingerprint, now = () => new Date(), req, user }: ResolveConflictOptions,
): Promise<{ status: 'kept' | 'taken' }> {
  const actor = getActivePayloadUser(user)
  if (!actor || (actor.role !== 'admin' && actor.role !== 'editor')) {
    throw new ConflictActionError('Only editors and admins can resolve import conflicts.', 403)
  }

  if (!incomingFingerprint) {
    throw new ConflictActionError('Say which incoming values the action answers: reload the page and try again.', 400)
  }

  const id = Number(conflictID)
  if (!Number.isInteger(id)) throw new ConflictActionError('This import conflict does not exist.', 404)
  // Which document the conflict is on; then that document's lock, the one the
  // import and every save of the document take too, then the conflict's row.
  // Everything checked and read below is read under them.
  const named = await findOne<StoredConflict>(payload, 'import-conflicts', id, req)
  if (!named) throw new ConflictActionError('This import conflict does not exist.', 404)
  const transaction = await transactionOf(payload, req)
  if (transaction) {
    await lockDocument(transaction, conflictDocumentKey(named))
    if (!(await lockImportConflict(transaction, id))) {
      throw new ConflictActionError('This import conflict does not exist.', 404)
    }
  }
  const conflict = transaction ? await findOne<StoredConflict>(payload, 'import-conflicts', id, req) : named
  if (!conflict) throw new ConflictActionError('This import conflict does not exist.', 404)
  if (conflict.status !== 'open') {
    throw new ConflictActionError(
      `This import conflict is ${conflict.status}, no longer open: reload the page to see the document as it is now.`,
      409,
    )
  }
  if (conflict.incomingFingerprint !== incomingFingerprint) {
    throw new ConflictActionError(
      `Since this page was loaded, ${importSourceOf(conflict.collection)} brought newer values: reload the page to see them, then choose again.`,
      409,
    )
  }

  if (isConflictedGlobal(conflict.collection)) {
    await resolveOnGlobal(payload, conflict.collection, conflict, action, req)
  } else {
    await resolveOnDocument(payload, conflict, action, req)
  }

  const status = statusFor[action]
  await payload.update({
    ...importWrite,
    collection: 'import-conflicts',
    data: { resolvedAt: now().toISOString(), resolvedBy: actor.id, status } as never,
    depth: 0,
    id: conflict.id,
    req,
  })
  return { status }
}

/** The lock of the document (or global) a conflict is on. */
function conflictDocumentKey(conflict: StoredConflict): string {
  if (isConflictedGlobal(conflict.collection)) return documentLockKey(conflict.collection)
  return documentLockKey(conflict.collection, documentID(conflict.document) ?? `conflict-${conflict.id}`)
}

/** What keep mine writes: the incoming fingerprint as the one answered, and the flag cleared. */
function keepWrite(incoming: { importFingerprint: string; importFingerprintFields: string[] }): Data {
  return {
    importFingerprint: incoming.importFingerprint,
    importFingerprintFields: incoming.importFingerprintFields,
    openImportConflict: false,
  }
}

async function resolveOnDocument(
  payload: Payload,
  conflict: StoredConflict,
  action: ConflictAction,
  req: ResolveConflictOptions['req'],
): Promise<void> {
  const rules = rulesOf(conflict.collection as ImportedCollectionSlug)
  const collection = conflict.collection as CollectionSlug
  const id = documentID(conflict.document)
  const doc = id === null ? undefined : await findOne<StoredDoc>(payload, collection, id, req, true)
  if (!doc) throw new ConflictActionError('The document of this import conflict no longer exists.', 404)

  const incoming = incomingOf(rules, conflict.incomingValues)
  await payload.update({
    ...importWrite,
    collection,
    data: (action === 'take' ? { ...incomingWrite(incoming), openImportConflict: false } : keepWrite(incoming)) as never,
    depth: 0,
    // An editor's unpublished draft stays a draft: the write goes onto it.
    draft: doc._status === 'draft',
    id: doc.id,
    req,
  })
}

async function resolveOnGlobal(
  payload: Payload,
  global: ConflictedGlobal,
  conflict: StoredConflict,
  action: ConflictAction,
  req: ResolveConflictOptions['req'],
): Promise<void> {
  const incoming = globalIncoming(importedGlobalRules[global], conflict.incomingValues)
  await payload.updateGlobal({
    ...importWrite,
    data: (action === 'take' ? globalIncomingWrite(incoming) : keepWrite(incoming)) as never,
    depth: 0,
    req,
    slug: global,
  })
}
