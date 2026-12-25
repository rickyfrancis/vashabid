import type { CollectionConfig } from 'payload'

import {
  canAccessAdminPanel,
  canCreateGrammarProgress,
  canDeleteGrammarProgress,
  canReadGrammarProgress,
  canUpdateGrammarProgress,
} from '../src/lib/payload/access'
import { learnerField } from './grammar-path-fields'
import { forceLearnerOwner } from './hooks/grammar-path'
import { examField } from './exam-field'

/**
 * Dictation (#146): what a learner wrote for a sentence of a listening task they had checked, and whether it was right.
 * Each check is kept. Owned like exam attempts: a learner reads their own, and writes them through the server. Deleted
 * with the account, and in its download.
 */
export const ExamDictations: CollectionConfig = {
  slug: 'exam-dictations',
  access: {
    admin: canAccessAdminPanel,
    create: canCreateGrammarProgress,
    delete: canDeleteGrammarProgress,
    read: canReadGrammarProgress,
    update: canUpdateGrammarProgress,
  },
  admin: {
    defaultColumns: ['learner', 'task', 'sentence', 'isRight', 'createdAt'],
    description: 'Sentences of listening tasks that learners wrote down as dictation. Written by the server.',
    group: 'Learners',
  },
  fields: [
    learnerField,
    examField(),
    { name: 'task', type: 'relationship', index: true, label: 'Listening task', maxDepth: 0, relationTo: 'exam-tasks', required: true },
    { name: 'sentence', type: 'number', admin: { description: 'The place of the sentence among those of the task, from 0.' }, label: 'Sentence', min: 0, required: true },
    {
      name: 'sentenceHash',
      type: 'text',
      admin: { description: 'A hash of the sentence: a check is shown only while its sentence is the same.', readOnly: true },
      label: 'Sentence hash',
      required: true,
    },
    { name: 'given', type: 'textarea', label: 'Written', maxLength: 400 },
    { name: 'isRight', type: 'checkbox', defaultValue: false, label: 'Right' },
  ],
  hooks: {
    beforeValidate: [forceLearnerOwner],
  },
}
