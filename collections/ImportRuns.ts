import type { Access, CollectionConfig, JSONField } from 'payload'

import { canAccessAdminPanel, isAdminOrEditor } from '../src/lib/payload/access'
import { bundleCollections, bundleTargets } from '../src/lib/worter-import/bundle'

type JSONSchema4 = ReturnType<NonNullable<JSONField['typescriptSchema']>[number]>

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

/**
 * The JSON schema of a run's list (its import conflicts, its archived
 * documents): one entry per document. A list is one JSON value, so a run
 * with tens of thousands of entries saves in one bind parameter; an array
 * field writes one row per entry and fails past Postgres's 65,535 bind
 * parameters. Each document is filterable in its own collection (the
 * import conflicts list, "Archived by the import" on the collection).
 */
function runListSchema(
  extra: Record<string, JSONSchema4>,
  extraRequired: string[],
): JSONSchema4 {
  return {
    type: 'array',
    items: {
      type: 'object',
      additionalProperties: false,
      properties: {
        collection: { type: 'string', enum: [...bundleCollections] },
        document: {
          type: 'object',
          additionalProperties: false,
          properties: {
            relationTo: { type: 'string', enum: [...bundleCollections] },
            value: { type: 'number' },
          },
          required: ['relationTo', 'value'],
        },
        importKey: { type: 'string' },
        title: { type: 'string' },
        ...extra,
      },
      required: ['collection', 'document', 'importKey', 'title', ...extraRequired],
    },
  }
}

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
    defaultColumns: ['worterVersion', 'status', 'startedAt', 'durationMs', 'subset'],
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
      name: 'status',
      type: 'select',
      admin: {
        description:
          'Failed: the load stopped part-way. The writes before the error are listed; run the import again.',
      },
      defaultValue: 'succeeded',
      index: true,
      options: [
        { label: 'Succeeded', value: 'succeeded' },
        { label: 'Failed', value: 'failed' },
      ],
      required: true,
    },
    {
      name: 'error',
      type: 'textarea',
      admin: {
        condition: (data) => data?.status === 'failed',
        description: 'Why the load stopped.',
      },
      label: 'Error',
    },
    {
      name: 'subset',
      type: 'checkbox',
      admin: {
        description:
          'A subset of Wörter (the seed fixture): content it leaves out stays as it is, nothing is archived.',
      },
      defaultValue: false,
      label: 'Subset (seed fixture)',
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
        {
          // Not required: runs recorded before #42 have none.
          name: 'durationMs',
          type: 'number',
          admin: {
            description:
              'How long this collection took to load, its count check included (the words: the search index and retired words too).',
          },
          label: 'Duration (ms)',
          min: 0,
        },
      ],
      label: 'Counts per collection',
    },
    {
      name: 'conflicts',
      type: 'json',
      admin: {
        description:
          'Every import conflict this run found: edited documents Wörter changed. Each entry names the document, its collection and import key, and links the import conflict (see Import conflicts).',
        readOnly: true,
      },
      defaultValue: [],
      label: 'Import conflicts',
      typescriptSchema: [() => runListSchema({ conflict: { type: 'number' } }, ['conflict'])],
    },
    {
      name: 'archived',
      type: 'json',
      admin: {
        description:
          'Documents this run archived because the Wörter version no longer has them; edited ones are marked. Filter a collection by "Archived by the import" to work through them.',
        readOnly: true,
      },
      defaultValue: [],
      label: 'Archived documents',
      typescriptSchema: [() => runListSchema({ edited: { type: 'boolean' } }, ['edited'])],
    },
    {
      name: 'warnings',
      type: 'json',
      admin: {
        description:
          'What did not come in cleanly: grammar explanations that did not convert from Markdown to rich text (fix them by hand), and seed scenario links that found no match (dropped). Each entry names the kind, the document and what happened.',
        readOnly: true,
      },
      defaultValue: [],
      label: 'Warnings',
      typescriptSchema: [
        () => ({
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              document: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  relationTo: { type: 'string', enum: ['grammar-topics', 'scenarios'] },
                  value: { type: 'number' },
                },
                required: ['relationTo', 'value'],
              },
              kind: { type: 'string', enum: ['explanation', 'scenario-link'] },
              message: { type: 'string' },
              title: { type: 'string' },
            },
            required: ['document', 'kind', 'message', 'title'],
          },
        }),
      ],
    },
  ],
}
