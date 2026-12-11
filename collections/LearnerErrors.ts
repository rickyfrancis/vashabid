import type { CollectionConfig } from 'payload'

import {
  canAccessAdminPanel,
  isAdmin,
  isAdminOrEditor,
  publishedActiveOrEditorial,
} from '../src/lib/payload/access'
import { contentVersions } from '../src/lib/payload/fields'
import { cefrLevels } from '../src/lib/content/cefr'
import { importedLearnerErrors } from '../src/lib/worter-import/learner-errors'
import { enforceEditorDrafts } from './hooks/content'
import { createEditedFlagHook } from './hooks/imported'
import { importedSidebar, writtenByWorterImport } from './imported-sidebar'

const levelOptions = cefrLevels.map((level) => ({ label: level, value: level }))

const figure = (name: string, label: string, description?: string) =>
  ({ name, type: 'number', admin: { description, readOnly: true, width: '20%' }, label }) as const

/**
 * Learner errors (#33): one error type (articles, word order, wrong
 * endings…) as real learners make it, with how often per CEFR level and real
 * learner sentences with their corrections. A grammar topic's page shows the
 * sentences labelled with it. Imported from Wörter's `learner_errors` and
 * `learner_error_examples`, keyed by the error type; published as reviewed
 * (ADR 0005).
 */
export const LearnerErrors: CollectionConfig = {
  slug: 'learner-errors',
  access: {
    admin: canAccessAdminPanel,
    create: isAdminOrEditor,
    delete: isAdmin,
    read: publishedActiveOrEditorial,
    readVersions: isAdminOrEditor,
    update: isAdminOrEditor,
  },
  admin: {
    defaultColumns: ['errorType', 'description', 'topic', 'lifecycleStatus', '_status'],
    description:
      'Errors real learners make, per error type: how often at each CEFR level, and learner sentences with their corrections for the grammar topic pages.',
    listSearchableFields: ['errorType', 'description'],
    useAsTitle: 'errorType',
  },
  defaultSort: 'errorType',
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'errorType',
          type: 'text',
          admin: { description: 'Wörter’s code for the error type (G_Art).', width: '50%' },
          label: 'Error type',
          required: true,
        },
        {
          name: 'topic',
          type: 'relationship',
          admin: { description: 'The grammar topic the error type belongs to.', width: '50%' },
          label: 'Grammar topic',
          relationTo: 'grammar-topics',
        },
      ],
    },
    {
      name: 'description',
      type: 'textarea',
      admin: { description: 'What the error is, in English.' },
      label: 'Description',
    },
    {
      name: 'levels',
      type: 'array',
      access: { create: writtenByWorterImport, update: writtenByWorterImport },
      admin: {
        description: 'Measured in learner texts per CEFR level; written only by the Wörter import.',
        readOnly: true,
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'level',
              type: 'select',
              admin: { readOnly: true, width: '20%' },
              label: 'Level',
              options: levelOptions,
              required: true,
            },
            figure('texts', 'Texts'),
            figure('words', 'Words'),
            figure('errors', 'Errors'),
            figure('per100Words', 'Per 100 words', 'Errors per 100 words learners wrote.'),
          ],
        },
      ],
      label: 'Figures per level',
      labels: { plural: 'Levels', singular: 'Level' },
    },
    {
      name: 'examples',
      type: 'array',
      admin: { description: 'Real learner sentences: the grammar topic’s page shows those labelled with it.' },
      fields: [
        {
          name: 'learnerSentence',
          type: 'textarea',
          admin: { description: 'As the learner wrote it, the wrong part in [brackets].' },
          label: 'Learner sentence',
          required: true,
        },
        { name: 'correctedSentence', type: 'textarea', label: 'Corrected sentence', required: true },
        {
          type: 'row',
          fields: [
            { name: 'level', type: 'select', admin: { width: '25%' }, label: 'Level', options: levelOptions, required: true },
            {
              name: 'topic',
              type: 'relationship',
              admin: { width: '50%' },
              index: true,
              label: 'Grammar topic',
              relationTo: 'grammar-topics',
            },
            {
              name: 'textId',
              type: 'text',
              admin: { description: 'The learner text it comes from.', width: '25%' },
              label: 'Text id',
            },
          ],
        },
      ],
      label: 'Learner sentences',
      labels: { plural: 'Learner sentences', singular: 'Learner sentence' },
    },
    importedSidebar({
      archived: 'an archived error type disappears from the grammar topic pages.',
      importKey: 'The error type: how the Wörter import recognises it. Empty for error types added in Vashabid.',
    }),
  ],
  hooks: {
    beforeChange: [createEditedFlagHook(importedLearnerErrors)],
    beforeOperation: [enforceEditorDrafts],
  },
  labels: { plural: 'Learner errors', singular: 'Learner error' },
  versions: contentVersions,
}
