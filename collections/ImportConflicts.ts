import type { Access, CollectionConfig } from 'payload'

import { canAccessAdminPanel, isAdminOrEditor } from '../src/lib/payload/access'
import { conflictActionEndpoints } from '../src/lib/worter-import/conflict-endpoints'
import { importedGlobalRules } from '../src/lib/worter-import/imported-rules'
import { importedCollections } from '../src/lib/worter-import/imported-slugs'

/**
 * open: Wörter brings other values for an edited document. taken / kept: the
 * conflict actions ("take Wörter's version", "keep mine"). withdrawn: a later
 * import closed it (the document was no longer edited, Wörter no longer
 * differs, or Wörter dropped the document).
 */
export const importConflictStatuses = ['open', 'taken', 'kept', 'withdrawn'] as const
export type ImportConflictStatus = (typeof importConflictStatuses)[number]

/** Written only by the Wörter import (`overrideAccess`). */
const writtenByWorterImport: Access = () => false

/**
 * One import conflict per edited document (ADR 0001: per document, not per
 * field), for every imported collection. It keeps the incoming values, ready
 * to apply as they are, and their fingerprint, for the conflict actions.
 */
export const ImportConflicts: CollectionConfig = {
  slug: 'import-conflicts',
  access: {
    admin: canAccessAdminPanel,
    create: writtenByWorterImport,
    delete: writtenByWorterImport,
    read: isAdminOrEditor,
    update: writtenByWorterImport,
  },
  admin: {
    defaultColumns: ['title', 'document', 'collection', 'status', 'worterVersion', 'updatedAt'],
    description:
      'Edited documents for which a newer Wörter import brings other values. The document is left as the editor has it.',
    group: 'Wörter import',
    useAsTitle: 'title',
  },
  defaultSort: '-updatedAt',
  // "Take Wörter's version" and "keep mine": the only way a conflict closes
  // outside an import. Each checks who asks itself.
  endpoints: conflictActionEndpoints,
  fields: [
    {
      // The conflict's document, what Wörter would change and the actions.
      name: 'conflict',
      type: 'ui',
      admin: { components: { Field: '/src/components/admin/import-conflicts/conflict-page#ImportConflictPage' } },
      label: 'Import conflict',
    },
    {
      name: 'title',
      type: 'text',
      admin: { description: 'The document as Wörter names it (a word’s headword).' },
      label: 'Document',
      required: true,
    },
    {
      name: 'status',
      type: 'select',
      defaultValue: 'open',
      index: true,
      label: 'Status',
      options: importConflictStatuses.map((status) => ({
        label: status[0].toUpperCase() + status.slice(1),
        value: status,
      })),
      required: true,
    },
    {
      name: 'collection',
      type: 'select',
      index: true,
      admin: { description: 'The imported collection, or the imported global, the conflict is on.' },
      label: 'Collection',
      options: [...importedCollections, ...Object.keys(importedGlobalRules)],
      required: true,
    },
    {
      name: 'importKey',
      type: 'text',
      index: true,
      label: 'Import key',
      required: true,
    },
    {
      name: 'document',
      type: 'relationship',
      admin: {
        components: { Cell: '/src/components/admin/import-conflicts/conflict-document-cell#ConflictDocumentCell' },
        description: 'The edited document, left as it is (none for a global).',
      },
      label: 'Edited document',
      relationTo: [...importedCollections],
      // Required for a collection's conflict; a global's links no document. A withdrawn one may have outlived its document.
      validate: (value: unknown, { siblingData }: { siblingData: { collection?: unknown; status?: unknown } }) =>
        value || siblingData?.status === 'withdrawn' || Object.hasOwn(importedGlobalRules, String(siblingData?.collection))
          ? true
          : 'An import conflict on a collection links its document.',
    },
    {
      name: 'incomingValues',
      type: 'json',
      admin: { description: 'The values the Wörter version brings, as the import would write them.' },
      label: 'Incoming values',
      required: true,
    },
    {
      name: 'incomingFingerprint',
      type: 'text',
      admin: { description: 'The fingerprint of the incoming values.' },
      label: 'Incoming fingerprint',
      required: true,
    },
    {
      name: 'worterVersion',
      type: 'text',
      admin: { description: 'The Wörter version that brought the incoming values.' },
      label: 'Wörter version',
      required: true,
    },
    {
      name: 'resolvedBy',
      type: 'relationship',
      admin: { description: 'The editor who took Wörter’s version or kept theirs.', readOnly: true },
      label: 'Resolved by',
      relationTo: 'users',
    },
    {
      name: 'resolvedAt',
      type: 'date',
      admin: { date: { pickerAppearance: 'dayAndTime' }, readOnly: true },
      label: 'Resolved at',
    },
  ],
}
