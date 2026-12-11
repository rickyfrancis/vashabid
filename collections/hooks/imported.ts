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

/**
 * Keeps an imported collection's stored `edited` flag current on every save,
 * by the editor or the import, so the admin list can filter by it.
 */
export function createEditedFlagHook<TRow extends { importKey: string }>(
  rules: ImportedCollection<TRow>,
): CollectionBeforeChangeHook {
  return ({ data, originalDoc, req }) => {
    const saved = { ...(originalDoc ?? {}), ...data, ...(restoresAsDraft(req) ? { _status: 'draft' } : {}) }
    return { ...data, edited: isEdited(rules, saved) }
  }
}
