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
 * A learner's mark done / not done on a grammar topic (spec #15): a marked
 * topic is done whatever its exercises say. One per learner and topic, owned
 * like the vocabulary.
 */
export const GrammarDoneMarks: CollectionConfig = {
  slug: 'grammar-done-marks',
  access: {
    admin: canAccessAdminPanel,
    create: canCreateGrammarProgress,
    delete: canDeleteGrammarProgress,
    read: canReadGrammarProgress,
    update: canUpdateGrammarProgress,
  },
  admin: {
    defaultColumns: ['learner', 'topic', 'done', 'updatedAt'],
    description: 'Grammar topics learners have marked done.',
    group: 'Learners',
  },
  fields: [
    learnerField,
    {
      name: 'topic',
      type: 'relationship',
      access: { update: isAdminField },
      hasMany: false,
      index: true,
      label: 'Grammar topic',
      maxDepth: 0,
      relationTo: 'grammar-topics',
      required: true,
    },
    {
      name: 'done',
      type: 'checkbox',
      admin: { description: 'Marked done; cleared when the learner marks it not done.' },
      defaultValue: true,
      label: 'Done',
    },
  ],
  hooks: {
    beforeValidate: [forceLearnerOwner],
  },
  indexes: [{ fields: ['learner', 'topic'], unique: true }],
}
