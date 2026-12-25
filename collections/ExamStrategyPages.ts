import type { CollectionConfig } from 'payload'

import { examPartKeys, examParts } from '../src/features/exam/parts'
import { importedExamStrategyPages } from '../src/lib/exam-import/imported-exam'
import { strategyLanguages } from '../src/lib/exam-import/study-schema'
import { canAccessAdminPanel, isAdmin, isAdminOrEditor } from '../src/lib/payload/access'
import { contentVersions } from '../src/lib/payload/fields'
import { enforceEditorDrafts } from './hooks/content'
import { enforceStrategyPagePublication } from './hooks/exam-study'
import { createEditedFlagHook } from './hooks/imported'
import { importedSidebar } from './imported-sidebar'
import { examField } from './exam-field'

/**
 * Strategy pages (#193): one page per exam part and language, from the exam bundle (ADR 0008). The body is Markdown
 * limited to `##` headings, paragraphs, lists, bold and italic.
 */
export const ExamStrategyPages: CollectionConfig = {
  slug: 'exam-strategy-pages',
  access: {
    admin: canAccessAdminPanel,
    create: isAdminOrEditor,
    delete: isAdmin,
    read: isAdminOrEditor,
    readVersions: isAdminOrEditor,
    update: isAdminOrEditor,
  },
  admin: {
    defaultColumns: ['title', 'part', 'language', 'lifecycleStatus', '_status'],
    description: 'What an exam part asks, the traps and the time, from the exam bundle. Learners cannot list them.',
    group: 'Exam practice',
    listSearchableFields: ['title', 'importKey'],
    useAsTitle: 'title',
  },
  defaultSort: 'importKey',
  fields: [
    examField(),
    { name: 'title', type: 'text', label: 'Title', required: true },
    {
      type: 'row',
      fields: [
        {
          name: 'part',
          type: 'select',
          admin: { width: '50%' },
          index: true,
          label: 'Part',
          options: examPartKeys.map((value) => ({ label: examParts[value].label, value })),
          required: true,
        },
        {
          name: 'language',
          type: 'select',
          admin: { width: '50%' },
          label: 'Language',
          options: strategyLanguages.map((value) => ({ label: value, value })),
          required: true,
        },
      ],
    },
    {
      name: 'body',
      type: 'textarea',
      admin: { description: 'Markdown: ## headings, paragraphs, lists with - or 1., **bold** and *italic*. No HTML, links or images.' },
      label: 'Body',
      required: true,
    },
    importedSidebar({
      uniquePerExam: true,
      archived: 'archived strategy pages are no longer shown.',
      importKey: 'The page’s key in the exam bundle (part and language): how the exam import recognises it. Empty for pages written here.',
      names: { importName: 'exam import', source: 'exam bundle' },
    }),
  ],
  hooks: {
    beforeChange: [createEditedFlagHook(importedExamStrategyPages)],
    beforeOperation: [enforceEditorDrafts],
    beforeValidate: [enforceStrategyPagePublication],
  },
  indexes: [{ fields: ['exam', 'importKey'], unique: true }],
  labels: { plural: 'Strategy pages', singular: 'Strategy page' },
  versions: contentVersions,
}
