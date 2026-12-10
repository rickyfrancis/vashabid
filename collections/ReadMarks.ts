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
 * A learner's mark that they have read a reading sentence (#38): one per
 * learner and sentence, made when they mark it read and deleted when they
 * mark it unread. Owned like exercise results and done marks: a learner reads
 * only their own, and writes them through the server, never the API.
 */
export const ReadMarks: CollectionConfig = {
  slug: 'read-marks',
  access: {
    admin: canAccessAdminPanel,
    create: canCreateGrammarProgress,
    delete: canDeleteGrammarProgress,
    read: canReadGrammarProgress,
    update: canUpdateGrammarProgress,
  },
  admin: {
    defaultColumns: ['learner', 'sentence', 'createdAt'],
    description: 'Reading sentences learners have marked read.',
    group: 'Learners',
  },
  fields: [
    learnerField,
    {
      name: 'sentence',
      type: 'relationship',
      access: { update: isAdminField },
      hasMany: false,
      index: true,
      label: 'Reading sentence',
      maxDepth: 0,
      relationTo: 'reading-pool',
      required: true,
    },
  ],
  hooks: {
    beforeValidate: [forceLearnerOwner],
  },
  indexes: [{ fields: ['learner', 'sentence'], unique: true }],
}
