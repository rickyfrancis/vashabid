import type { CollectionConfig } from 'payload'

import { examTopicKeys, examTopics } from '../src/features/exam/parts'
import { wordTypeNames, wordTypes } from '../src/features/words/constants'
import { importedListEntries } from '../src/lib/exam-word-list/imported-list'
import { canAccessAdminPanel, isAdmin, isAdminOrEditor } from '../src/lib/payload/access'
import { contentVersions } from '../src/lib/payload/fields'
import { enforceEditorDrafts } from './hooks/content'
import { createEditedFlagHook } from './hooks/imported'
import { importedSidebar } from './imported-sidebar'
import { examField } from './exam-field'

/**
 * The exam word list (#145): one list entry per word the exam expects, with its exam topics and the word it matched.
 * From a private file through `pnpm import:exam-words`, like the exam tasks (ADR 0008), and read only by editors and
 * admins through the API. It never writes to the words: exam topics are not Wörter's topics.
 */
export const ExamListEntries: CollectionConfig = {
  slug: 'exam-list-entries',
  access: {
    admin: canAccessAdminPanel,
    create: isAdminOrEditor,
    delete: isAdmin,
    read: isAdminOrEditor,
    readVersions: isAdminOrEditor,
    update: isAdminOrEditor,
  },
  admin: {
    defaultColumns: ['lemma', 'wordType', 'topics', 'word', 'lifecycleStatus'],
    description: 'The exam word list (DTZ), one entry per word, with its exam topics. Learners cannot list it.',
    group: 'Exam practice',
    useAsTitle: 'lemma',
  },
  defaultSort: 'lemma',
  fields: [
    examField(),
    { name: 'lemma', type: 'text', index: true, label: 'Lemma', required: true },
    {
      name: 'wordType',
      type: 'select',
      label: 'Word type',
      options: wordTypes.map((value) => ({ label: wordTypeNames[value], value })),
      required: true,
    },
    {
      name: 'topics',
      type: 'select',
      admin: { description: 'None: listed under "Other topics".' },
      hasMany: true,
      label: 'Exam topics',
      options: examTopicKeys.map((value) => ({ label: examTopics[value], value })),
    },
    {
      name: 'settledBy',
      type: 'text',
      admin: { description: 'The slug the file names where lemma and word type match more than one word.' },
      label: 'Word named in the file',
    },
    {
      name: 'word',
      type: 'relationship',
      admin: { description: 'The word the entry matched. Empty: a missing word, or more than one matched.' },
      index: true,
      label: 'Word',
      maxDepth: 0,
      relationTo: 'words',
    },
    importedSidebar({
      uniquePerExam: true,
      archived: 'archived entries are no longer on the exam word list.',
      importKey: 'Lemma and word type: how the import of the exam word list recognises the entry.',
      names: { importName: 'import of the exam word list', source: 'exam word list' },
    }),
  ],
  hooks: {
    beforeChange: [createEditedFlagHook(importedListEntries)],
    beforeOperation: [enforceEditorDrafts],
  },
  indexes: [{ fields: ['exam', 'importKey'], unique: true }],
  labels: { plural: 'Exam word list', singular: 'List entry' },
  versions: contentVersions,
}
