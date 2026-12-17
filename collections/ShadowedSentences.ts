import type { CollectionConfig } from 'payload'

import {
  canAccessAdminPanel,
  canCreateGrammarProgress,
  canDeleteGrammarProgress,
  canReadGrammarProgress,
  canUpdateGrammarProgress,
  isAdminField,
} from '../src/lib/payload/access'
import { shadowingRatings } from '../src/features/shadowing/ratings'
import { learnerField } from './grammar-path-fields'
import { forceLearnerOwner } from './hooks/grammar-path'

/**
 * A sentence a learner has shadowed on a day (#87): made when its four steps
 * are finished, one per learner, German text and UTC day. The sentence is its
 * text, as in the sibling rule: the same sentence under two words is one, and
 * the record outlives the example. Owned like read marks: a learner reads only
 * their own and writes them through the server, never the API.
 */
export const ShadowedSentences: CollectionConfig = {
  slug: 'shadowed-sentences',
  access: {
    admin: canAccessAdminPanel,
    create: canCreateGrammarProgress,
    delete: canDeleteGrammarProgress,
    read: canReadGrammarProgress,
    update: canUpdateGrammarProgress,
  },
  admin: {
    defaultColumns: ['learner', 'sentence', 'day', 'rating'],
    description: 'Sentences learners have shadowed, per day. Written by the server.',
    group: 'Learners',
  },
  fields: [
    learnerField,
    {
      name: 'sentence',
      type: 'text',
      access: { update: isAdminField },
      admin: { description: 'The German text, without extra spaces.' },
      label: 'Sentence',
      required: true,
    },
    {
      name: 'day',
      type: 'date',
      access: { update: isAdminField },
      admin: { date: { pickerAppearance: 'dayOnly' }, description: 'The UTC day, stored at midnight UTC.' },
      label: 'Day',
      required: true,
    },
    {
      name: 'rating',
      type: 'select',
      admin: { description: 'How the learner found it, if they said so.' },
      label: 'Rating',
      options: shadowingRatings.map((value) => ({ label: value === 'ok' ? 'OK' : value[0].toUpperCase() + value.slice(1), value })),
    },
  ],
  hooks: {
    beforeValidate: [forceLearnerOwner],
  },
  indexes: [{ fields: ['learner', 'sentence', 'day'], unique: true }],
}
