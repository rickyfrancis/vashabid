import type { CollectionConfig } from 'payload'

import { federalStateKeys, federalStates, lidAnswers, lidTopicKeys, lidTopics } from '../src/features/exam/lid'
import { importedLidQuestions } from '../src/lib/lid-import/imported-questions'
import { canAccessAdminPanel, isAdmin, isAdminOrEditor } from '../src/lib/payload/access'
import { contentVersions } from '../src/lib/payload/fields'
import { enforceEditorDrafts } from './hooks/content'
import { createEditedFlagHook } from './hooks/imported'
import { resetCardsOfChangedQuestion } from './hooks/lid-questions'
import { importedSidebar } from './imported-sidebar'
import { examField } from './exam-field'

/**
 * The question catalogue of the test "Leben in Deutschland" (#152): general questions and those of each federal state,
 * from a private folder through `pnpm import:lid`, like the exam tasks (ADR 0008). Its reuse terms are unclear, so only
 * learners granted the test see it, through the site; nobody lists it through the API but editors and admins. A
 * picture is a file of a private folder that only the site reads.
 */
export const LidQuestions: CollectionConfig = {
  slug: 'lid-questions',
  access: {
    admin: canAccessAdminPanel,
    create: isAdminOrEditor,
    delete: isAdmin,
    read: isAdminOrEditor,
    readVersions: isAdminOrEditor,
    update: isAdminOrEditor,
  },
  admin: {
    defaultColumns: ['number', 'state', 'question', 'topic', 'lifecycleStatus'],
    description: 'The question catalogue of the test "Leben in Deutschland". Learners granted the test learn and practise it.',
    group: 'Exam practice',
    listSearchableFields: ['question', 'importKey'],
    useAsTitle: 'question',
  },
  defaultSort: 'importKey',
  fields: [
    examField('lid'),
    {
      type: 'row',
      fields: [
        { name: 'number', type: 'number', admin: { description: 'Its number in the catalogue.', width: '33%' }, label: 'Number', min: 1, required: true },
        {
          name: 'state',
          type: 'select',
          admin: { description: 'Empty: a general question.', width: '33%' },
          index: true,
          label: 'Federal state',
          options: federalStateKeys.map((value) => ({ label: federalStates[value], value })),
        },
        {
          name: 'topic',
          type: 'select',
          admin: { width: '34%' },
          index: true,
          label: 'Topic',
          options: lidTopicKeys.map((value) => ({ label: lidTopics[value], value })),
          required: true,
        },
      ],
    },
    { name: 'question', type: 'textarea', label: 'Question', required: true },
    {
      name: 'options',
      type: 'array',
      admin: { description: 'In order: the first is a, the second b.' },
      fields: [{ name: 'text', type: 'text', label: 'Option', required: true }],
      label: 'Options',
      maxRows: 4,
      minRows: 4,
      required: true,
    },
    { name: 'answer', type: 'select', label: 'Right option', options: lidAnswers.map((value) => ({ label: value, value })), required: true },
    {
      name: 'picture',
      type: 'group',
      admin: { description: 'Shown with the question. The file is in the lid-pictures folder of MEDIA_DIR, named by its hash.' },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'file', type: 'text', admin: { readOnly: true, width: '50%' }, label: 'File' },
            { name: 'mimeType', type: 'text', admin: { readOnly: true, width: '50%' }, label: 'Type' },
          ],
        },
        { name: 'alt', type: 'textarea', admin: { description: 'What it shows, in German, for those who can’t see it.' }, label: 'Text alternative' },
        { name: 'credit', type: 'text', label: 'Credit' },
      ],
      label: 'Picture',
    },
    {
      name: 'explanation',
      type: 'group',
      admin: { description: 'Optional: why the right option is right. None is written where the catalogue folder has none.' },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'german', type: 'textarea', admin: { width: '50%' }, label: 'Simple German' },
            { name: 'english', type: 'textarea', admin: { width: '50%' }, label: 'English' },
          ],
        },
      ],
      label: 'Explanation',
    },
    importedSidebar({
      uniquePerExam: true,
      archived: 'archived questions are no longer asked; their cards stay but no longer come up.',
      importKey: 'allgemein-<number> or <state>-<number>: how the catalogue import recognises the question.',
      names: { importName: 'catalogue import', source: 'question catalogue' },
    }),
  ],
  hooks: {
    afterChange: [resetCardsOfChangedQuestion],
    beforeChange: [createEditedFlagHook(importedLidQuestions)],
    beforeOperation: [enforceEditorDrafts],
  },
  indexes: [{ fields: ['exam', 'importKey'], unique: true }],
  labels: { plural: 'Leben in Deutschland questions', singular: 'Leben in Deutschland question' },
  versions: contentVersions,
}
