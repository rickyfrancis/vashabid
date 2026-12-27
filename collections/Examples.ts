import type { CollectionConfig, Field, FieldAccess } from 'payload'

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
} from '../src/lib/payload/fields'
import { playsOnlyFrom } from '../src/lib/security-headers'
import { exampleKindNames, exampleKinds, importedExamples } from '../src/lib/worter-import/examples'
import { createBanglaReviewHook } from './hooks/bangla-review'
import { enforceEditorDrafts } from './hooks/content'
import { setHasRecording, validateExampleMeaning } from './hooks/examples'
import { createEditedFlagHook } from './hooks/imported'
import {
  allWordsMaxBatchField,
  exampleGrammarTopicField,
  exampleGrammarTopicsField,
  validateExampleOwner,
} from './examples/grammar-fields'
import { unknownWordsField } from './examples/i-plus-one-fields'
import { recordingCreditFields } from './examples/recording-credit-fields'
import { tokenLinksField } from './examples/token-links'
import { relinkExample } from './hooks/token-links'

/** Measured figures and the import key: written only by the Wörter import (`overrideAccess`). */
const writtenByWorterImport: FieldAccess = () => false

export const exampleLifecycleStatuses = ['active', 'archived'] as const

const isNewsSentence = (data: Partial<Record<string, unknown>>): boolean =>
  data.kind === 'news-sentence'

/**
 * Examples: German sentences that show a word or a grammar topic in use, with
 * their English translation and recording, and the grammar topics found in
 * them (#31). Imported from Wörter's `examples` (keyed by the word's import
 * key, the kind and the German sentence) and `grammar_examples` (keyed by the
 * topic id and the German sentence). The Bangla translation is Vashabid's own
 * (#43): never imported.
 */
export const Examples: CollectionConfig = {
  slug: 'examples',
  access: {
    admin: canAccessAdminPanel,
    create: isAdminOrEditor,
    delete: isAdmin,
    read: publishedActiveOrEditorial,
    readVersions: isAdminOrEditor,
    update: isAdminOrEditor,
  },
  admin: {
    defaultColumns: [
      'germanSentence',
      'word',
      'grammarTopic',
      'batch',
      'rank',
      'kind',
      'order',
      'hasRecording',
      'review.banglaStatus',
      'lifecycleStatus',
      '_status',
    ],
    description:
      'German sentences that show a word or a grammar topic in use, with their English translation and recording, in Wörter’s order per word or topic.',
    listSearchableFields: ['germanSentence'],
    useAsTitle: 'germanSentence',
  },
  defaultSort: ['word', 'order'],
  fields: [
    {
      name: 'germanSentence',
      type: 'textarea',
      admin: {
        description: 'The German sentence as learners read it. Word links (#24) are made from this text.',
      },
      label: 'German sentence',
      required: true,
    },
    {
      name: 'english',
      type: 'group',
      fields: [
        {
          name: 'translation',
          type: 'textarea',
          admin: { description: 'The sentence in English, sentence for sentence. News sentences often have none.' },
          label: 'English translation',
        },
      ],
      label: 'English',
    },
    createBanglaLearnerFields([
      {
        name: 'translation',
        type: 'textarea',
        admin: { description: 'The sentence in Bangla. Learners see it once Bangla reviewed is ticked.' },
        label: 'Bangla translation',
      },
    ]),
    {
      type: 'row',
      fields: [
        {
          name: 'word',
          type: 'relationship',
          admin: {
            description: 'The word the example shows. An example has a word or a grammar topic.',
            width: '50%',
          },
          index: true,
          label: 'Word',
          maxDepth: 0,
          relationTo: 'words',
          validate: validateExampleOwner,
        },
        {
          name: 'meaningId',
          type: 'text',
          admin: {
            components: {
              Field: '/src/components/admin/examples/meaning-picker#MeaningPicker',
            },
            description: 'The meaning of the word the example shows, picked from the word’s meanings.',
            width: '50%',
          },
          index: true,
          label: 'Meaning',
          validate: validateExampleMeaning,
        },
      ],
    },
    // The word's batch and rank, read through the relationship and stored
    // nowhere: the list filters and sorts by them (#43).
    ...(['batch', 'rank'] as const).map(
      (name): Field => ({
        name,
        type: 'number',
        admin: { condition: (data) => Boolean(data?.word), description: `The word’s ${name}.`, readOnly: true },
        label: name === 'batch' ? 'Batch' : 'Rank',
        virtual: `word.${name}`,
      }),
    ),
    {
      type: 'row',
      fields: [exampleGrammarTopicField, exampleGrammarTopicsField],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'kind',
          type: 'select',
          admin: { description: 'Where the sentence comes from.', width: '50%' },
          index: true,
          label: 'Example kind',
          options: exampleKinds.map((kind) => ({ label: exampleKindNames[kind], value: kind })),
          required: true,
        },
        {
          name: 'order',
          type: 'number',
          admin: { description: 'Position among the word’s examples; the word page follows it.', width: '50%' },
          index: true,
          label: 'Order',
          min: 0,
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'recordingUrl',
          type: 'text',
          admin: { description: `A link to a recording of the sentence. Vashabid stores no audio. ${playsOnlyFrom}`, width: '75%' },
          label: 'Recording link',
        },
        {
          name: 'hasRecording',
          type: 'checkbox',
          admin: { description: 'Set from the recording link on every save.', readOnly: true, width: '25%' },
          defaultValue: false,
          index: true,
          label: 'Has recording',
        },
      ],
    },
    recordingCreditFields,
    {
      name: 'news',
      type: 'group',
      admin: { condition: isNewsSentence },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'articleUrl',
              type: 'text',
              admin: { description: 'The news article the sentence appeared in.', width: '50%' },
              label: 'Article link',
            },
            {
              name: 'date',
              type: 'date',
              admin: { date: { pickerAppearance: 'dayOnly' }, width: '50%' },
              label: 'Date',
            },
          ],
        },
      ],
      label: 'News article',
    },
    {
      type: 'collapsible',
      admin: { initCollapsed: false, position: 'sidebar' },
      fields: [
        {
          name: 'lifecycleStatus',
          type: 'select',
          access: { create: isAdminField, update: isAdminField },
          admin: {
            description:
              'Archive instead of deleting: archived examples disappear from public pages while versions remain intact.',
          },
          defaultValue: 'active',
          index: true,
          label: 'Public lifecycle',
          options: exampleLifecycleStatuses.map((status) => ({
            label: status[0].toUpperCase() + status.slice(1),
            value: status,
          })),
          required: true,
        },
        {
          name: 'scores',
          type: 'group',
          admin: {
            description:
              'How comprehensible the sentence is for a learner of the word. Measured by Wörter; recomputed from the token links when an editor changes the sentence.',
          },
          fields: [
            allWordsMaxBatchField,
            {
              name: 'otherWordsMaxBatch',
              type: 'number',
              access: { create: writtenByWorterImport, update: writtenByWorterImport },
              admin: {
                description: 'The highest batch of the sentence’s other words (0 when it has none).',
                readOnly: true,
              },
              label: 'Other words’ highest batch',
            },
            unknownWordsField,
          ],
          label: 'i+1 scores',
        },
        tokenLinksField,
        {
          name: 'importKey',
          type: 'text',
          access: { create: writtenByWorterImport, update: writtenByWorterImport },
          admin: {
            description:
              'The word’s import key and the German sentence: how the Wörter import recognises this example. Empty for examples written in Vashabid.',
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
    beforeChange: [setHasRecording, relinkExample, createEditedFlagHook(importedExamples), createBanglaReviewHook('examples')],
    beforeOperation: [enforceEditorDrafts],
  },
  versions: contentVersions,
}
