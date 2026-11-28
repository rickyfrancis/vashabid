import type { Access, CollectionConfig } from 'payload'

import { canAccessAdminPanel, isAdminOrEditor } from '../src/lib/payload/access'
import { bundleCollections, bundleTargets } from '../src/lib/worter-import/bundle'

/** Import runs are written only by the Wörter import (`overrideAccess`). */
const writtenByWorterImport: Access = () => false

const count = (name: string, label: string, description: string) =>
  ({
    name,
    type: 'number',
    admin: { description },
    defaultValue: 0,
    label,
    min: 0,
    required: true,
  }) as const

export const ImportRuns: CollectionConfig = {
  slug: 'import-runs',
  access: {
    admin: canAccessAdminPanel,
    create: writtenByWorterImport,
    delete: writtenByWorterImport,
    read: isAdminOrEditor,
    update: writtenByWorterImport,
  },
  admin: {
    defaultColumns: ['worterVersion', 'startedAt', 'durationMs', 'counts'],
    description:
      'One row per execution of a Wörter import: the Wörter version it brought in and what it did. Written only by the import.',
    group: 'Wörter import',
    useAsTitle: 'worterVersion',
  },
  defaultSort: '-startedAt',
  fields: [
    {
      name: 'worterVersion',
      type: 'text',
      admin: {
        description:
          'The Wörter release tag, or local:<hash prefix> for a local Wörter database.',
      },
      index: true,
      label: 'Wörter version',
      required: true,
    },
    {
      name: 'sourceSha256',
      type: 'text',
      label: 'Source SHA-256',
      required: true,
    },
    {
      name: 'startedAt',
      type: 'date',
      admin: { date: { pickerAppearance: 'dayAndTime' } },
      label: 'Started',
      required: true,
    },
    {
      name: 'finishedAt',
      type: 'date',
      admin: { date: { pickerAppearance: 'dayAndTime' } },
      label: 'Finished',
      required: true,
    },
    {
      name: 'durationMs',
      type: 'number',
      admin: { description: 'How long the load took, in milliseconds.' },
      label: 'Duration (ms)',
      min: 0,
      required: true,
    },
    {
      name: 'counts',
      type: 'array',
      fields: [
        {
          name: 'collection',
          type: 'select',
          // Every target collection and global (a global counts as one document).
          options: [...bundleTargets],
          required: true,
        },
        count('inBundle', 'In bundle', 'Rows in the prepared bundle.'),
        count(
          'loaded',
          'Loaded',
          'Bundle rows stored after the load (the count check: equal to In bundle).',
        ),
        count('created', 'Created', 'New documents, created and published.'),
        count('updated', 'Updated', 'Unedited documents Wörter changed.'),
        count('archived', 'Archived', 'Documents the Wörter version no longer has.'),
        count('untouched', 'Untouched', 'Documents already as Wörter has them.'),
        count('conflicts', 'Import conflicts', 'Edited documents Wörter changed; left as they are.'),
      ],
      label: 'Counts per collection',
    },
    {
      name: 'conflicts',
      type: 'array',
      admin: {
        description: 'Every import conflict this run found: edited documents Wörter changed.',
      },
      fields: [
        { name: 'title', type: 'text', label: 'Document', required: true },
        { name: 'collection', type: 'select', options: [...bundleCollections], required: true },
        { name: 'importKey', type: 'text', label: 'Import key', required: true },
        {
          name: 'document',
          type: 'relationship',
          label: 'Edited document',
          relationTo: [...bundleCollections],
          required: true,
        },
        {
          name: 'conflict',
          type: 'relationship',
          label: 'Import conflict',
          relationTo: 'import-conflicts',
          required: true,
        },
      ],
      label: 'Import conflicts',
    },
    {
      name: 'archived',
      type: 'array',
      admin: {
        description:
          'Documents this run archived because the Wörter version no longer has them. Edited ones are marked.',
      },
      fields: [
        { name: 'title', type: 'text', label: 'Document', required: true },
        { name: 'collection', type: 'select', options: [...bundleCollections], required: true },
        { name: 'importKey', type: 'text', label: 'Import key', required: true },
        {
          name: 'document',
          type: 'relationship',
          label: 'Archived document',
          relationTo: [...bundleCollections],
          required: true,
        },
        { name: 'edited', type: 'checkbox', defaultValue: false, label: 'Edited' },
      ],
      label: 'Archived documents',
    },
    {
      name: 'warnings',
      type: 'array',
      admin: {
        description:
          'What did not come in cleanly: grammar explanations that did not convert from Markdown to rich text (fix them by hand), and seed scenario links that found no match (dropped).',
      },
      fields: [
        {
          name: 'kind',
          type: 'select',
          options: [
            { label: 'Grammar explanation', value: 'explanation' },
            { label: 'Seed scenario link', value: 'scenario-link' },
          ],
          required: true,
        },
        { name: 'title', type: 'text', label: 'Document', required: true },
        {
          name: 'document',
          type: 'relationship',
          label: 'Document',
          relationTo: ['grammar-topics', 'scenarios'],
          required: true,
        },
        { name: 'message', type: 'textarea', label: 'What happened', required: true },
      ],
      label: 'Warnings',
    },
  ],
}
