import type { CollectionConfig } from 'payload'

import { levelAreaPoints } from '../src/features/exam/scoring'
import {
  canAccessAdminPanel,
  canCreateGrammarProgress,
  canDeleteGrammarProgress,
  canReadGrammarProgress,
  canUpdateGrammarProgress,
  isAdminField,
} from '../src/lib/payload/access'
import { learnerField } from './grammar-path-fields'
import { forceLearnerOwner } from './hooks/grammar-path'

const isPaper = (data: { kind?: string }) => data?.kind === 'paper'

/**
 * What a learner has finished for the exam (#136): a speaking task on a day, or a practice exam on paper with the
 * points they typed in. Levels are not stored, they follow from the points (`src/features/exam/scoring.ts`). Owned like
 * read marks: a learner reads their own and writes them through the server, never the API.
 */
export const ExamAttempts: CollectionConfig = {
  slug: 'exam-attempts',
  access: {
    admin: canAccessAdminPanel,
    create: canCreateGrammarProgress,
    delete: canDeleteGrammarProgress,
    read: canReadGrammarProgress,
    update: canUpdateGrammarProgress,
  },
  admin: {
    defaultColumns: ['learner', 'kind', 'day'],
    description: 'Speaking tasks and practice exams that learners have finished. Written by the server.',
    group: 'Learners',
  },
  fields: [
    learnerField,
    {
      name: 'kind',
      type: 'select',
      access: { update: isAdminField },
      label: 'Kind',
      options: [
        { label: 'Speaking task', value: 'speaking' },
        { label: 'Practice exam on paper', value: 'paper' },
      ],
      required: true,
    },
    {
      name: 'day',
      type: 'date',
      admin: { date: { pickerAppearance: 'dayOnly' }, description: 'The day in Germany, stored at midnight UTC.' },
      label: 'Day',
      required: true,
    },
    {
      name: 'task',
      type: 'relationship',
      admin: { condition: (data) => data?.kind === 'speaking' },
      label: 'Exam task',
      maxDepth: 0,
      relationTo: 'exam-tasks',
    },
    {
      name: 'name',
      type: 'text',
      admin: { condition: isPaper, description: 'What the learner calls this practice exam.' },
      label: 'Name',
    },
    {
      type: 'row',
      admin: { condition: isPaper },
      fields: [
        { name: 'hoerenLesen', type: 'number', label: 'Hören and Lesen', max: levelAreaPoints['hoeren-lesen'].max, min: 0 },
        { name: 'schreiben', type: 'number', label: 'Schreiben', max: levelAreaPoints.schreiben.max, min: 0 },
        { name: 'sprechen', type: 'number', label: 'Sprechen', max: levelAreaPoints.sprechen.max, min: 0 },
      ],
    },
  ],
  hooks: {
    beforeValidate: [forceLearnerOwner],
  },
  // Speaking only: a practice exam on paper has no task, and Postgres takes no two empty values for the same.
  indexes: [{ fields: ['learner', 'task', 'day'], unique: true }],
}
