import type { CollectionConfig } from 'payload'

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

/**
 * A learner's mark that they have studied a study letter (#195): one per learner and letter, made when they mark it
 * and deleted when they undo it. The letter is named by its key in the exam bundle, so a mark outlives a new import.
 * Owned like read marks: a learner reads only their own, and writes through the server, never the API.
 */
export const ExamStudyMarks: CollectionConfig = {
  slug: 'exam-study-marks',
  access: {
    admin: canAccessAdminPanel,
    create: canCreateGrammarProgress,
    delete: canDeleteGrammarProgress,
    read: canReadGrammarProgress,
    update: canUpdateGrammarProgress,
  },
  admin: {
    defaultColumns: ['learner', 'letterKey', 'createdAt'],
    description: 'Study letters learners have marked as studied.',
    group: 'Learners',
  },
  fields: [
    learnerField,
    { name: 'letterKey', type: 'text', access: { update: isAdminField }, index: true, label: 'Study letter key', required: true },
  ],
  hooks: { beforeValidate: [forceLearnerOwner] },
  indexes: [{ fields: ['learner', 'letterKey'], unique: true }],
}
