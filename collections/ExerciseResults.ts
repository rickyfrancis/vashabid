import type { CollectionConfig, Field } from 'payload'

import { exerciseGradingNames, exerciseGradings } from '../src/features/grammar/exercises/model'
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

/** One answer's outcome: right or not (exact grading) and how many of its items were right. */
const outcomeFields: Field[] = [
  {
    name: 'answeredAt',
    type: 'date',
    admin: { date: { pickerAppearance: 'dayAndTime' }, readOnly: true },
    label: 'Answered at',
    required: true,
  },
  {
    name: 'correct',
    type: 'checkbox',
    admin: { description: 'Exact grading: every item right. A model answer is not graded.' },
    defaultValue: false,
    label: 'Right',
  },
  { name: 'itemsRight', type: 'number', label: 'Items right', min: 0 },
  { name: 'itemsTotal', type: 'number', label: 'Items', min: 0 },
]

/**
 * A learner's results on one grammar exercise (spec #15): the latest result,
 * which a retry replaces, and every attempt in order. Owned by the learner
 * like the vocabulary: the owner is stamped from the request, and the unique
 * index on learner and exercise keeps one document per exercise. Current
 * state, not editorial content: no drafts.
 */
export const ExerciseResults: CollectionConfig = {
  slug: 'exercise-results',
  access: {
    admin: canAccessAdminPanel,
    create: canCreateGrammarProgress,
    delete: canDeleteGrammarProgress,
    read: canReadGrammarProgress,
    update: canUpdateGrammarProgress,
  },
  admin: {
    defaultColumns: ['learner', 'exercise', 'grading', 'correct', 'itemsRight', 'itemsTotal', 'answeredAt'],
    description: 'Each learner’s latest result on a grammar exercise, with every attempt.',
    group: 'Learners',
  },
  fields: [
    learnerField,
    {
      name: 'exercise',
      type: 'relationship',
      access: { update: isAdminField },
      hasMany: false,
      index: true,
      label: 'Exercise',
      maxDepth: 0,
      relationTo: 'grammar-exercises',
      required: true,
    },
    {
      name: 'grading',
      type: 'select',
      label: 'Grading',
      options: exerciseGradings.map((value) => ({ label: exerciseGradingNames[value], value })),
      required: true,
    },
    ...outcomeFields,
    {
      name: 'attempts',
      type: 'array',
      admin: { description: 'Every answer, oldest first; the latest is the result above.', readOnly: true },
      fields: outcomeFields,
      label: 'Attempts',
    },
  ],
  hooks: {
    beforeValidate: [forceLearnerOwner],
  },
  indexes: [{ fields: ['learner', 'exercise'], unique: true }],
}
