import type { Field, FieldAccess } from 'payload'

import { isAdminField } from '../src/lib/payload/access'
import { createImportBookkeepingFields } from '../src/lib/payload/fields'

/** The import key: written only by the imports (`overrideAccess`). */
export const writtenByWorterImport: FieldAccess = () => false

/**
 * The sidebar the imported collections of #33 and the exam import share: the public lifecycle
 * (archive instead of deleting), the read-only import key and the import's
 * bookkeeping.
 */
export function importedSidebar({
  archived,
  importKey,
  names,
  uniquePerExam = false,
}: {
  archived: string
  importKey: string
  /** The import that writes the collection; the Wörter import unless named. */
  names?: Parameters<typeof createImportBookkeepingFields>[0]
  /** The collection has an exam (#214): the key is unique within it, by an index the collection declares. */
  uniquePerExam?: boolean
}): Field {
  return {
    type: 'collapsible',
    admin: { initCollapsed: false, position: 'sidebar' },
    fields: [
      {
        name: 'lifecycleStatus',
        type: 'select',
        access: { create: isAdminField, update: isAdminField },
        admin: { description: `Archive instead of deleting: ${archived}` },
        defaultValue: 'active',
        index: true,
        label: 'Public lifecycle',
        options: [
          { label: 'Active', value: 'active' },
          { label: 'Archived', value: 'archived' },
        ],
        required: true,
      },
      {
        name: 'importKey',
        type: 'text',
        access: { create: writtenByWorterImport, update: writtenByWorterImport },
        admin: { description: importKey, readOnly: true },
        index: true,
        label: 'Import key',
        unique: !uniquePerExam,
      },
      ...createImportBookkeepingFields(names),
    ],
    label: 'Review and publishing',
  }
}
