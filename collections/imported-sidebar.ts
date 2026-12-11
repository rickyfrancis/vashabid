import type { Field, FieldAccess } from 'payload'

import { isAdminField } from '../src/lib/payload/access'
import { createImportBookkeepingFields } from '../src/lib/payload/fields'

/** The import key: written only by the Wörter import (`overrideAccess`). */
export const writtenByWorterImport: FieldAccess = () => false

/**
 * The sidebar every imported collection of #33 shares: the public lifecycle
 * (archive instead of deleting), the read-only import key and the import's
 * bookkeeping.
 */
export function importedSidebar({ archived, importKey }: { archived: string; importKey: string }): Field {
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
        unique: true,
      },
      ...createImportBookkeepingFields(),
    ],
    label: 'Review and publishing',
  }
}
