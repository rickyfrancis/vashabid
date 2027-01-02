import type { CollectionConfig, Field } from 'payload'

import { examTopics } from '../src/features/exam/parts'
import { studyRegisters } from '../src/features/exam/study-types'
import { importedExamStudyLetters } from '../src/lib/exam-import/imported-exam'
import { canAccessAdminPanel, isAdmin, isAdminOrEditor } from '../src/lib/payload/access'
import { contentVersions } from '../src/lib/payload/fields'
import { enforceEditorDrafts } from './hooks/content'
import { enforceStudyLetterPublication } from './hooks/exam-study'
import { createEditedFlagHook } from './hooks/imported'
import { importedSidebar } from './imported-sidebar'
import { examField } from './exam-field'
import { topicIdeaField } from './topic-idea-field'

const json = (name: string, label: string, description: string): Field => ({
  name,
  type: 'json',
  admin: { description },
  label,
  required: true,
})

/**
 * Study letters (#193): example letters for a letter task, read before writing, from the exam bundle like the tasks
 * (ADR 0008). Every sentence holds its German, English and Bangla; the letter's parts stay JSON as the bundle has them,
 * so that an editor can correct a typo in the admin area, and a later import keeps it (ADR 0001). Only editors and
 * admins read them through the API; the site reads them with `src/features/exam/study.ts`.
 */
export const ExamStudyLetters: CollectionConfig = {
  slug: 'exam-study-letters',
  access: {
    admin: canAccessAdminPanel,
    create: isAdminOrEditor,
    delete: isAdmin,
    read: isAdminOrEditor,
    readVersions: isAdminOrEditor,
    update: isAdminOrEditor,
  },
  admin: {
    defaultColumns: ['title', 'topic', 'register', 'order', 'lifecycleStatus', '_status'],
    description:
      'Example letters for the writing part, read before writing, from the exam bundle. Learners cannot list them. Letters written here are not shown to learners; study letters come from the bundle.',
    group: 'Exam practice',
    listSearchableFields: ['title', 'importKey'],
    useAsTitle: 'title',
  },
  defaultSort: 'order',
  fields: [
    examField(),
    { name: 'title', type: 'text', label: 'Title', required: true },
    {
      type: 'row',
      fields: [
        {
          name: 'topic',
          type: 'select',
          admin: { width: '34%' },
          label: 'Topic',
          options: Object.entries(examTopics).map(([value, label]) => ({ label, value })),
          required: true,
        },
        {
          name: 'register',
          type: 'select',
          admin: { width: '33%' },
          label: 'Register',
          options: studyRegisters.map((value) => ({ label: value, value })),
          required: true,
        },
        { name: 'order', type: 'number', admin: { step: 1, width: '33%' }, index: true, label: 'Order', min: 1, required: true },
      ],
    },
    topicIdeaField(),
    { name: 'situation', type: 'textarea', label: 'Situation', required: true },
    {
      name: 'points',
      type: 'array',
      admin: { description: 'The four points of the task.' },
      fields: [{ name: 'text', type: 'text', required: true }],
      label: 'Points',
      maxRows: 4,
      minRows: 4,
      required: true,
    },
    json('greeting', 'Greeting', 'A sentence: id, german, english, bangla, and where it has them phrases, variants and audio.'),
    json('opening', 'Opening', 'A list of 1 to 2 sentences.'),
    json('sections', 'Sections', 'Four sections, one per point: point, sentences (2 to 3), a2 (1 to 2) and whyB1.'),
    json('closing', 'Closing', 'A list of 1 to 2 sentences.'),
    json('signOff', 'Sign-off', 'A sentence.'),
    { name: 'signature', type: 'text', label: 'Signature', required: true },
    json('criteria', 'Why it is B1', 'For each of task, communication, correctness and vocabulary: english, german and bangla.'),
    json('phraseTable', 'Phrase table', 'A list of purpose and sentence id.'),
    importedSidebar({
      uniquePerExam: true,
      archived: 'archived study letters are no longer shown.',
      importKey: 'The letter’s key in the exam bundle: how the exam import recognises it. Empty for letters written here.',
      names: { importName: 'exam import', source: 'exam bundle' },
    }),
  ],
  hooks: {
    beforeChange: [createEditedFlagHook(importedExamStudyLetters)],
    beforeOperation: [enforceEditorDrafts],
    beforeValidate: [enforceStudyLetterPublication],
  },
  indexes: [{ fields: ['exam', 'importKey'], unique: true }],
  labels: { plural: 'Study letters', singular: 'Study letter' },
  versions: contentVersions,
}
