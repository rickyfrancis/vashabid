import type { Access, CollectionConfig, FieldAccess } from 'payload'

import { canAccessAdminPanel } from '../src/lib/payload/access'
import { getActivePayloadUser } from '../src/lib/payload/access/values'
import { createImportBookkeepingFields } from '../src/lib/payload/fields'
import { importedBatches } from '../src/lib/worter-import/batches'
import { createEditedFlagHook } from './hooks/imported'

/** Batches are measured figures: written only by the Wörter import (`overrideAccess`). */
const writtenByWorterImport: Access = () => false
const fieldWrittenByWorterImport: FieldAccess = () => false

/** The public reads active batches; editors and admins read every batch. */
const activeOrEditorial: Access = ({ req }) => {
  const user = getActivePayloadUser(req.user)
  if (user?.role === 'admin' || user?.role === 'editor') return true
  return { lifecycleStatus: { equals: 'active' } }
}

const measuredFigure = (name: string, label: string, description: string) =>
  ({
    name,
    type: 'number',
    access: { create: fieldWrittenByWorterImport, update: fieldWrittenByWorterImport },
    admin: { description, readOnly: true },
    label,
    required: true,
  }) as const

export const batchLifecycleStatuses = ['active', 'archived'] as const

export const Batches: CollectionConfig = {
  slug: 'batches',
  access: {
    admin: canAccessAdminPanel,
    create: writtenByWorterImport,
    delete: writtenByWorterImport,
    read: activeOrEditorial,
    readVersions: ({ req }) => {
      const user = getActivePayloadUser(req.user)
      return user?.role === 'admin' || user?.role === 'editor'
    },
    update: writtenByWorterImport,
  },
  admin: {
    defaultColumns: ['batch', 'words', 'coverageSpoken', 'coverageWritten', 'gainSpoken'],
    description:
      'Groups of 100 words by rank, with the share of film and TV German (spoken) and of the news (written) the words up to each batch cover. Measured by Wörter, written only by the Wörter import.',
    group: 'Wörter import',
    useAsTitle: 'batch',
  },
  defaultSort: 'batch',
  fields: [
    {
      ...measuredFigure('batch', 'Batch', 'The batch number: batch 1 holds ranks 1–100.'),
      index: true,
      unique: true,
    },
    measuredFigure('words', 'Words', 'How many words the batch holds (the last batch holds fewer).'),
    {
      type: 'row',
      fields: [
        measuredFigure(
          'coverageSpoken',
          'Spoken coverage (%)',
          'The share of film and TV German the words up to this batch cover.',
        ),
        measuredFigure('gainSpoken', 'Spoken gain (%)', 'What this batch adds to the spoken coverage.'),
      ],
    },
    {
      type: 'row',
      fields: [
        measuredFigure(
          'coverageWritten',
          'Written coverage (%)',
          'The share of the news the words up to this batch cover.',
        ),
        measuredFigure('gainWritten', 'Written gain (%)', 'What this batch adds to the written coverage.'),
      ],
    },
    {
      name: 'lifecycleStatus',
      type: 'select',
      access: { create: fieldWrittenByWorterImport, update: fieldWrittenByWorterImport },
      admin: {
        description: 'Archived when the Wörter version no longer has the batch; never deleted.',
        position: 'sidebar',
        readOnly: true,
      },
      defaultValue: 'active',
      index: true,
      label: 'Public lifecycle',
      options: batchLifecycleStatuses.map((status) => ({
        label: status[0].toUpperCase() + status.slice(1),
        value: status,
      })),
      required: true,
    },
    {
      name: 'importKey',
      type: 'text',
      access: { create: fieldWrittenByWorterImport, update: fieldWrittenByWorterImport },
      admin: {
        description: 'The batch number: how the Wörter import recognises this batch.',
        position: 'sidebar',
        readOnly: true,
      },
      index: true,
      label: 'Import key',
      unique: true,
    },
    {
      type: 'collapsible',
      admin: { position: 'sidebar' },
      fields: createImportBookkeepingFields(),
      label: 'Wörter import',
    },
  ],
  hooks: {
    beforeChange: [createEditedFlagHook(importedBatches)],
  },
  versions: { drafts: false, maxPerDoc: 50 },
}
