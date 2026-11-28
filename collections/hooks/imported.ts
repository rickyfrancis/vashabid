import type { CollectionBeforeChangeHook } from 'payload'

import { isEdited, type ImportedCollection } from '../../src/lib/worter-import/imported-collection'

/**
 * Keeps an imported collection's stored `edited` flag current on every save,
 * by the editor or the import, so the admin list can filter by it.
 */
export function createEditedFlagHook<TRow extends { importKey: string }>(
  rules: ImportedCollection<TRow>,
): CollectionBeforeChangeHook {
  return ({ data, originalDoc }) => {
    const saved = { ...(originalDoc ?? {}), ...data }
    return { ...data, edited: isEdited(rules, saved) }
  }
}
