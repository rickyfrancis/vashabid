import type { CollectionConfig, FieldAccess } from 'payload'

import {
  canAccessAdminPanel,
  isAdmin,
  isAdminField,
  isAdminOrEditor,
  publishedActiveOrEditorial,
} from '../src/lib/payload/access'
import {
  contentVersions,
  createBanglaLearnerFields,
  createImportBookkeepingFields,
  createReviewMetadataField,
  createSlugField,
} from '../src/lib/payload/fields'
import { wordUsageLabelNames, wordUsageLabels } from '../src/features/words/constants'
import { exampleKindNames, exampleKinds } from '../src/lib/worter-import/examples'
import { importedPhrases, phraseMatches, phraseTypeNames, phraseTypes } from '../src/lib/worter-import/phrases'
import { createBanglaReviewHook } from './hooks/bangla-review'
import { enforceEditorDrafts } from './hooks/content'
import { createEditedFlagHook } from './hooks/imported'

/** Measured figures and the import key: written only by the Wörter import (`overrideAccess`). */
const writtenByWorterImport: FieldAccess = () => false

export const phraseLifecycleStatuses = ['active', 'archived'] as const

const typeOptions = phraseTypes.map((type) => ({ label: phraseTypeNames[type], value: type }))

const figure = (name: string, label: string, description: string) =>
  ({ name, type: 'number', admin: { description, readOnly: true, width: '33%' }, label }) as const

/**
 * Phrases (#26): idioms, fixed phrases, proverbs, greetings and sayings,
 * with their English, an example and the words they contain. Imported from
 * Wörter's `phrases` and `phrase_words`, keyed by the phrase text; published
 * as reviewed (ADR 0005).
 */
export const Phrases: CollectionConfig = {
  slug: 'phrases',
  access: {
    admin: canAccessAdminPanel,
    create: isAdminOrEditor,
    delete: isAdmin,
    read: publishedActiveOrEditorial,
    readVersions: isAdminOrEditor,
    update: isAdminOrEditor,
  },
  admin: {
    defaultColumns: ['phrase', 'type', 'measures.sort', 'review.banglaStatus', 'lifecycleStatus', '_status'],
    description: 'Idioms, fixed phrases, proverbs and sayings from Wörter, most frequent first.',
    listSearchableFields: ['phrase'],
    useAsTitle: 'phrase',
  },
  defaultSort: 'measures.sort',
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Phrase',
          fields: [
            {
              name: 'phrase',
              type: 'text',
              admin: { description: 'The phrase as learners see it, for example "es tut mir leid".' },
              index: true,
              label: 'Phrase',
              required: true,
            },
            createSlugField({ label: 'Public URL slug', sourceField: 'phrase' }),
            {
              name: 'variants',
              type: 'array',
              admin: { description: 'Other ways the phrase is said or written.' },
              fields: [{ name: 'variant', type: 'text', label: 'Variant', required: true }],
              label: 'Variants',
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'type',
                  type: 'select',
                  admin: { description: 'What kind of phrase it is.', width: '50%' },
                  index: true,
                  label: 'Type',
                  options: typeOptions,
                  required: true,
                },
                {
                  name: 'types',
                  type: 'select',
                  admin: { description: 'Every type the phrase has, main type first.', width: '50%' },
                  hasMany: true,
                  label: 'All types',
                  options: typeOptions,
                },
              ],
            },
            {
              name: 'usageLabels',
              type: 'select',
              admin: { description: 'Labels that warn how the phrase is used (outdated, regional…).' },
              hasMany: true,
              label: 'Usage labels',
              options: wordUsageLabels.map((label) => ({ label: wordUsageLabelNames[label], value: label })),
            },
            {
              name: 'germanNote',
              type: 'textarea',
              admin: { description: 'A short German note: a synonym or what the phrase is used for.' },
              label: 'German note',
            },
            {
              name: 'english',
              type: 'group',
              fields: [
                {
                  name: 'terms',
                  type: 'array',
                  admin: { description: 'What the phrase means in English, most common first.' },
                  fields: [{ name: 'term', type: 'text', label: 'English', required: true }],
                  label: 'English',
                },
              ],
              label: 'English',
            },
          ],
        },
        {
          label: 'Example and words',
          fields: [
            {
              name: 'example',
              type: 'group',
              admin: { description: 'One sentence that shows the phrase in use, with its English.' },
              fields: [
                { name: 'germanSentence', type: 'textarea', label: 'German sentence' },
                { name: 'englishTranslation', type: 'textarea', label: 'English translation' },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'kind',
                      type: 'select',
                      admin: { width: '50%' },
                      label: 'Example kind',
                      options: exampleKinds.map((kind) => ({ label: exampleKindNames[kind], value: kind })),
                    },
                    {
                      name: 'sourceId',
                      type: 'number',
                      admin: { description: 'The sentence’s id at its source (a Tatoeba sentence).', width: '50%' },
                      label: 'Source id',
                    },
                  ],
                },
              ],
              label: 'Example',
            },
            {
              name: 'words',
              type: 'array',
              admin: {
                description:
                  'The words the phrase contains. The headword is the word Wörter files the phrase under.',
              },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'word',
                      type: 'relationship',
                      admin: { width: '70%' },
                      index: true,
                      label: 'Word',
                      maxDepth: 0,
                      relationTo: 'words',
                      required: true,
                    },
                    {
                      name: 'headword',
                      type: 'checkbox',
                      admin: { width: '30%' },
                      defaultValue: false,
                      label: 'Headword',
                    },
                  ],
                },
              ],
              label: 'Words',
            },
          ],
        },
        {
          label: 'Bangla support',
          admin: { description: 'Optional. Stays hidden from learners until Bangla reviewed is ticked.' },
          fields: [
            createBanglaLearnerFields([
              {
                name: 'meaning',
                type: 'text',
                admin: { description: 'What the phrase means in Bangla.' },
                label: 'Meaning',
              },
              {
                name: 'explanation',
                type: 'textarea',
                admin: { description: 'When and how the phrase is used, in Bangla (optional).' },
                label: 'Explanation',
              },
              {
                name: 'exampleTranslation',
                type: 'textarea',
                admin: { description: 'The example sentence in Bangla.' },
                label: 'Example translation',
              },
            ]),
          ],
        },
        {
          label: 'Frequency',
          admin: { description: 'Measured by Wörter in Tatoeba and the Leipzig news corpus. Read-only.' },
          fields: [
            {
              name: 'measures',
              type: 'group',
              access: { create: writtenByWorterImport, update: writtenByWorterImport },
              admin: { hideGutter: true, readOnly: true },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      ...figure('sort', 'Frequency rank', "Wörter's frequency rank: 0 is the most frequent phrase."),
                      index: true,
                    },
                    figure('tatoebaCount', 'Tatoeba sentences', 'Tatoeba sentences that contain the phrase.'),
                    figure('leipzigFrequency', 'News frequency', 'Occurrences in the Leipzig news corpus.'),
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'leipzigUnit',
                      type: 'text',
                      admin: { description: 'What Wörter counted in the news.', readOnly: true, width: '50%' },
                      label: 'Counted as',
                    },
                    {
                      name: 'match',
                      type: 'select',
                      admin: { description: 'How Wörter found the phrase in its corpora.', readOnly: true, width: '50%' },
                      label: 'Match',
                      options: phraseMatches.map((match) => ({ label: match[0].toUpperCase() + match.slice(1), value: match })),
                    },
                  ],
                },
              ],
              label: false,
            },
          ],
        },
      ],
    },
    {
      type: 'collapsible',
      admin: { initCollapsed: false, position: 'sidebar' },
      fields: [
        {
          name: 'lifecycleStatus',
          type: 'select',
          access: { create: isAdminField, update: isAdminField },
          admin: { description: 'Archive instead of deleting: archived phrases disappear from public pages.' },
          defaultValue: 'active',
          index: true,
          label: 'Public lifecycle',
          options: phraseLifecycleStatuses.map((status) => ({
            label: status[0].toUpperCase() + status.slice(1),
            value: status,
          })),
          required: true,
        },
        {
          name: 'importKey',
          type: 'text',
          access: { create: writtenByWorterImport, update: writtenByWorterImport },
          admin: {
            description: 'The phrase text Wörter has: how the Wörter import recognises it. Empty for phrases added in Vashabid.',
            readOnly: true,
          },
          index: true,
          label: 'Import key',
          unique: true,
        },
        ...createImportBookkeepingFields(),
      ],
      label: 'Review and publishing',
    },
    createReviewMetadataField(['bangla']),
  ],
  hooks: {
    beforeChange: [createEditedFlagHook(importedPhrases), createBanglaReviewHook('phrases')],
    beforeOperation: [enforceEditorDrafts],
  },
  labels: { plural: 'Phrases', singular: 'Phrase' },
  versions: contentVersions,
}
