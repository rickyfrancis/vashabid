import type { CollectionBeforeChangeHook, PayloadRequest } from 'payload'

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
 * Keeps an imported collection's stored `edited` flag current on every save,
 * by the editor or the import, so the admin list can filter by it. A
 * restored version keeps the fields the user may not write as the document
 * has them now (`withCurrentFields`), so the import still finds it and
 * compares it with the fingerprint of the last import.
 */
export function createEditedFlagHook<TRow extends { importKey: string }>(
  rules: ImportedCollection<TRow>,
): CollectionBeforeChangeHook {
  return ({ data, originalDoc, req }) => {
    const restoring = req?.context?.isRestoringVersion === true && originalDoc
    const written = restoring ? withCurrentFields(data, originalDoc) : data
    const saved = { ...(originalDoc ?? {}), ...written, ...(restoresAsDraft(req) ? { _status: 'draft' } : {}) }
    return { ...written, edited: isEdited(rules, saved) }
  }
}
