import type { CollectionBeforeChangeHook, CollectionSlug, PayloadRequest } from 'payload'
import { ValidationError } from 'payload'

import { documentLockKey, lockDocumentInRequest } from '../../src/lib/worter-import/conflict-lock'
import { WORTER_IMPORT_CONTEXT } from '../../src/lib/worter-import/context'
import { isEdited, type ImportedCollection } from '../../src/lib/worter-import/imported-collection'

/**
 * Whether this save restores a version as an unpublished draft. Payload's
 * restoreVersion runs the change hooks on the old version's data (with its
 * old `_status`) and sets `_status: 'draft'` only afterwards; the admin's
 * "restore as draft" asks for it with `?draft=true` (#19, carried over from
 * #18's review).
 */
function restoresAsDraft(req: Partial<PayloadRequest> | undefined): boolean {
  if (req?.context?.isRestoringVersion !== true) return false
  const draft = (req.query as Record<string, unknown> | undefined)?.draft
  return draft === true || draft === 'true'
}

type Data = Record<string, unknown>

function isPlainObject(value: unknown): value is Data {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * The restored data with every field it lacks taken from the document as it
 * is now, through groups and list rows (matched by row id). Payload hands a
 * restore the old version's data without the fields the user may not write
 * (the import key, the fingerprint, measured figures): a restore changes
 * only what the user could have changed.
 */
function withCurrentFields(restored: Data, current: Data): Data {
  const result: Data = { ...restored }
  for (const [key, now] of Object.entries(current)) {
    if (!Object.hasOwn(result, key)) {
      result[key] = now
    } else if (isPlainObject(result[key]) && isPlainObject(now)) {
      result[key] = withCurrentFields(result[key], now)
    } else if (Array.isArray(result[key]) && Array.isArray(now)) {
      const rowsNow = new Map(
        now.filter(isPlainObject).flatMap((row) => (row.id == null ? [] : [[row.id, row] as const])),
      )
      result[key] = (result[key] as unknown[]).map((row) => {
        const rowNow = isPlainObject(row) && row.id != null ? rowsNow.get(row.id) : undefined
        return rowNow && isPlainObject(row) ? withCurrentFields(row, rowNow) : row
      })
    }
  }
  return result
}

/**
 * What only the import and the conflict actions write. A save by anyone else
 * keeps them as the document has them now, read under the document's lock:
 * Payload fills them from the copy it read before the save waited for the
 * lock, which a conflict action or the import may have changed meanwhile.
 */
const importBookkeeping = [
  'archivedByImport',
  'importFingerprint',
  'importFingerprintFields',
  'importKey',
  'openImportConflict',
] as const

/**
 * The document's latest version (an unpublished draft included), read in the
 * save's transaction once it holds the document's lock; else the copy
 * Payload read before the save.
 */
async function currentDocument(
  collection: CollectionSlug,
  originalDoc: Data | undefined,
  req: PayloadRequest | undefined,
): Promise<Data | undefined> {
  const id = originalDoc?.id
  const payload = req?.payload
  if (!payload || (typeof id !== 'number' && typeof id !== 'string')) return originalDoc
  if (!(await lockDocumentInRequest(payload, req, documentLockKey(collection, id)))) return originalDoc
  const { docs } = await payload.find({
    collection,
    depth: 0,
    draft: true,
    limit: 1,
    overrideAccess: true,
    req,
    where: { id: { equals: id } },
  })
  return (docs[0] as unknown as Data | undefined) ?? originalDoc
}

/**
 * Keeps an imported collection's stored `edited` flag current on every save,
 * by the editor or the import, so the admin list can filter by it. Every
 * save of an existing document first takes the document's lock (the one the
 * import and the conflict actions take) and decides on the document as it is
 * then. A restored version keeps the fields the user may not write as the
 * document has them now (`withCurrentFields`), so the import still finds it
 * and compares it with the fingerprint of the last import.
 */
export function createEditedFlagHook<TRow extends { importKey: string }>(
  rules: ImportedCollection<TRow>,
): CollectionBeforeChangeHook {
  return async ({ collection, data, operation, originalDoc, req }) => {
    const current = operation === 'update' ? await currentDocument(collection.slug as CollectionSlug, originalDoc, req) : originalDoc
    // The import finds a document by its exam and key (#214): moved to another exam, it would be imported a second time.
    const imported = Boolean(current?.importKey) && current?.exam !== undefined
    if (imported && data.exam !== undefined && data.exam !== current?.exam) {
      const errors = [{ message: 'An imported document keeps the exam it was imported for.', path: 'exam' }]
      throw new ValidationError({ collection: collection.slug, errors: errors.map((error) => ({ ...error, label: 'Exam' })), id: originalDoc?.id, req })
    }
    const restoring = req?.context?.isRestoringVersion === true && current
    let written = restoring ? withCurrentFields(data, current) : data
    if (current && !req?.context?.[WORTER_IMPORT_CONTEXT]) {
      // The exam is the import's too, but only on what it wrote: it is free on a document written here.
      const kept: readonly string[] = imported ? [...importBookkeeping, 'exam'] : importBookkeeping
      written = { ...written, ...Object.fromEntries(kept.flatMap((field) => (field in current ? [[field, current[field]]] : []))) }
    }
    const saved = { ...(current ?? {}), ...written, ...(restoresAsDraft(req) ? { _status: 'draft' } : {}) }
    return { ...written, edited: isEdited(rules, saved) }
  }
}
