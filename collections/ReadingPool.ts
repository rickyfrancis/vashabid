import type { CollectionConfig, FieldAccess } from 'payload'

import { iPlusOneScores, newWordsInBatch } from '../src/features/token-links'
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
import { exampleKindNames, exampleKinds } from '../src/lib/worter-import/examples'
import { importedReadingPool } from '../src/lib/worter-import/reading-pool'
import { createBanglaReviewHook } from './hooks/bangla-review'
import { enforceEditorDrafts } from './hooks/content'
import { createEditedFlagHook } from './hooks/imported'
import { removeSentenceReadMarks } from './hooks/read-marks'
import { createRelinkHook } from './hooks/token-links'
import { allWordsMaxBatchField } from './examples/grammar-fields'
import { unknownWordsField } from './examples/i-plus-one-fields'
import { recordingCreditFields } from './examples/recording-credit-fields'
import { tokenLinksField } from './examples/token-links'

/** Measured figures and the import key: written only by the Wörter import (`overrideAccess`) and the relink. */
const writtenByWorterImport: FieldAccess = () => false

export const readingSentenceLifecycleStatuses = ['active', 'archived'] as const

/**
 * An editor's save relinks a reading sentence (#24's hook) when the sentence
 * or its batch changed, and rescores it: a reading sentence has no own word,
 * so every linked word counts, and its new words are its batch's.
 */
const relinkReadingSentence = createRelinkHook({
  score: (tokens, valueOf) => {
    const { otherWordsMaxBatch, unknownWords } = iPlusOneScores(tokens, null)
    const batch = valueOf('batch')
    return {
      allWordsMaxBatch: otherWordsMaxBatch,
      newWords: typeof batch === 'number' ? newWordsInBatch(tokens, batch) : 0,
      unknownWords,
    }
  },
  scoredBy: ['batch'],
})

/**
 * The reading pool (#34): sentences to read and listen to after learning a
 * batch, in Wörter's order per batch, with their translation, recording,
 * token links and i+1 scores. Imported from Wörter's `reading_pool`, keyed by
 * Wörter's id; published as reviewed (ADR 0005).
 */
export const ReadingPool: CollectionConfig = {
  slug: 'reading-pool',
  access: {
    admin: canAccessAdminPanel,
    create: isAdminOrEditor,
    delete: isAdmin,
    read: publishedActiveOrEditorial,
    readVersions: isAdminOrEditor,
    update: isAdminOrEditor,
  },
  admin: {
    defaultColumns: ['germanSentence', 'batch', 'order', 'kind', 'review.banglaStatus', 'lifecycleStatus', '_status'],
    description:
      'Sentences to read and listen to after learning a batch, in Wörter’s order per batch, with their translation and recording.',
    listSearchableFields: ['germanSentence'],
    useAsTitle: 'germanSentence',
  },
  defaultSort: ['batch', 'order'],
  fields: [
    {
      name: 'germanSentence',
      type: 'textarea',
      admin: { description: 'The German sentence as learners read it. Word links are made from this text.' },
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
          admin: { description: 'The sentence in English, sentence for sentence.' },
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
          name: 'batch',
          type: 'number',
          admin: { description: 'The batch after which the sentence is read.', width: '33%' },
          index: true,
          label: 'Batch',
          min: 1,
          required: true,
        },
        {
          name: 'order',
          type: 'number',
          admin: { description: 'Position among the batch’s reading sentences; the reading page follows it.', width: '33%' },
          label: 'Order',
          min: 0,
        },
        {
          name: 'kind',
          type: 'select',
          admin: { description: 'Where the sentence comes from.', width: '34%' },
          label: 'Kind',
          options: exampleKinds.map((kind) => ({ label: exampleKindNames[kind], value: kind })),
          required: true,
        },
      ],
    },
    {
      name: 'recordingUrl',
      type: 'text',
      admin: { description: `A link to a recording of the sentence. Vashabid stores no audio. ${playsOnlyFrom}` },
      label: 'Recording link',
    },
    recordingCreditFields,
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
              'Archive instead of deleting: archived sentences disappear from public pages while versions remain intact.',
          },
          defaultValue: 'active',
          index: true,
          label: 'Public lifecycle',
          options: readingSentenceLifecycleStatuses.map((status) => ({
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
              'How comprehensible the sentence is after its batch. Measured by Wörter; recomputed from the token links when an editor changes the sentence or its batch.',
          },
          fields: [
            {
              ...allWordsMaxBatchField,
              admin: {
                description: 'The highest batch of all the sentence’s words: from this batch on, a learner knows every word.',
                readOnly: true,
              },
            } as typeof allWordsMaxBatchField,
            {
              name: 'newWords',
              type: 'number',
              access: { create: writtenByWorterImport, update: writtenByWorterImport },
              admin: { description: 'How many of the sentence’s words are new in its batch.', readOnly: true },
              label: 'New words',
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
              'Wörter’s id of the sentence: how the Wörter import recognises it. Empty for sentences written in Vashabid.',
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
    beforeChange: [relinkReadingSentence, createEditedFlagHook(importedReadingPool), createBanglaReviewHook('reading-pool')],
    beforeDelete: [removeSentenceReadMarks],
    beforeOperation: [enforceEditorDrafts],
  },
  // A batch's sentences in order: one indexed query per reading page.
  indexes: [{ fields: ['batch', 'order'] }],
  labels: { plural: 'Reading pool', singular: 'Reading sentence' },
  typescript: { interface: 'ReadingSentence' },
  versions: contentVersions,
}
