import type { CollectionConfig } from 'payload'

import { importedExamForms } from '../src/lib/exam-import/imported-exam'
import { canAccessAdminPanel, isAdmin, isAdminOrEditor } from '../src/lib/payload/access'
import { contentVersions } from '../src/lib/payload/fields'
import { enforceEditorDrafts } from './hooks/content'
import { createEditedFlagHook } from './hooks/imported'
import { importedSidebar } from './imported-sidebar'
import { examField } from './exam-field'

/**
 * Exam forms: whole numbered practice exams, each the exam tasks of every
 * part in exam order. From the exam bundle, like the tasks (ADR 0008), and
 * read only by editors and admins through the API.
 */
export const ExamForms: CollectionConfig = {
  slug: 'exam-forms',
  access: {
    admin: canAccessAdminPanel,
    create: isAdminOrEditor,
    delete: isAdmin,
    read: isAdminOrEditor,
    readVersions: isAdminOrEditor,
    update: isAdminOrEditor,
  },
  admin: {
    defaultColumns: ['title', 'number', 'lifecycleStatus', '_status'],
    description: 'Whole practice exams (DTZ), each with its exam tasks in exam order. Learners cannot list them.',
    group: 'Exam practice',
    useAsTitle: 'title',
  },
  defaultSort: 'number',
  fields: [
    examField(),
    { name: 'title', type: 'text', label: 'Title', required: true },
    { name: 'number', type: 'number', label: 'Number', index: true, min: 1, required: true },
    {
      name: 'tasks',
      type: 'relationship',
      admin: { description: 'In exam order: Hören, Lesen, Schreiben (task A, then B), Sprechen.' },
      hasMany: true,
      label: 'Exam tasks',
      maxDepth: 0,
      relationTo: 'exam-tasks',
      required: true,
    },
    importedSidebar({
      uniquePerExam: true,
      archived: 'archived forms are no longer given to learners.',
      importKey: 'The form’s key in the exam bundle: how the exam import recognises it. Empty for forms made here.',
      names: { importName: 'exam import', source: 'exam bundle' },
    }),
  ],
  hooks: {
    beforeChange: [createEditedFlagHook(importedExamForms)],
    beforeOperation: [enforceEditorDrafts],
  },
  indexes: [{ fields: ['exam', 'importKey'], unique: true }],
  labels: { plural: 'Exam forms', singular: 'Exam form' },
  versions: contentVersions,
}
