import type { CollectionConfig } from 'payload'

import { examPhrasePurposes, examPhraseRegisters } from '../src/features/exam/phrases'
import { importedExamPhrases } from '../src/lib/exam-import/imported-exam'
import { canAccessAdminPanel, isAdmin, isAdminOrEditor } from '../src/lib/payload/access'
import { contentVersions } from '../src/lib/payload/fields'
import { enforceEditorDrafts } from './hooks/content'
import { createEditedFlagHook } from './hooks/imported'
import { importedSidebar } from './imported-sidebar'
import { examField } from './exam-field'

const options = (values: readonly string[]) => values.map((value) => ({ label: value, value }))

/**
 * Exam phrases (#147): phrases for a purpose in a letter or a conversation (complain, suggest, agree …), from the
 * exam bundle like the tasks (ADR 0008). Learners granted the DTZ learn them as phrase cards; nobody lists them
 * through the API but editors and admins. Not Wörter's phrases (`phrases`), which are idioms and fixed expressions.
 */
export const ExamPhrases: CollectionConfig = {
  slug: 'exam-phrases',
  access: {
    admin: canAccessAdminPanel,
    create: isAdminOrEditor,
    delete: isAdmin,
    read: isAdminOrEditor,
    readVersions: isAdminOrEditor,
    update: isAdminOrEditor,
  },
  admin: {
    defaultColumns: ['german', 'purpose', 'register', 'lifecycleStatus', '_status'],
    description: 'Phrases for a purpose in a letter or a conversation, from the exam bundle. Learners learn them as phrase cards.',
    group: 'Exam practice',
    listSearchableFields: ['german', 'english', 'importKey'],
    useAsTitle: 'german',
  },
  defaultSort: 'importKey',
  fields: [
    examField(),
    {
      type: 'row',
      fields: [
        { name: 'purpose', type: 'select', admin: { width: '50%' }, index: true, label: 'Purpose', options: options(examPhrasePurposes), required: true },
        {
          name: 'register',
          type: 'select',
          admin: { description: 'formal: for people one says Sie to; informal: du; both: either.', width: '50%' },
          label: 'Register',
          options: options(examPhraseRegisters),
          required: true,
        },
      ],
    },
    { name: 'german', type: 'text', label: 'German', required: true },
    { name: 'english', type: 'text', label: 'English', required: true },
    { name: 'example', type: 'textarea', admin: { description: 'One German sentence that uses the phrase.' }, label: 'Example', required: true },
    importedSidebar({
      uniquePerExam: true,
      archived: 'archived phrases no longer come up as phrase cards.',
      importKey: 'The phrase’s key in the exam bundle: how the exam import recognises it. Empty for phrases written here.',
      names: { importName: 'exam import', source: 'exam bundle' },
    }),
  ],
  hooks: {
    beforeChange: [createEditedFlagHook(importedExamPhrases)],
    beforeOperation: [enforceEditorDrafts],
  },
  indexes: [{ fields: ['exam', 'importKey'], unique: true }],
  labels: { plural: 'Exam phrases', singular: 'Exam phrase' },
  versions: contentVersions,
}
