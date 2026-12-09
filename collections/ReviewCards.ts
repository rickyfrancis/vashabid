import type { CollectionConfig } from 'payload'

import { reviewCardTypes, type ReviewCardType } from '../src/features/learning/review-types'
import {
  canAccessAdminPanel,
  canCreateReviewCards,
  canDeleteReviewCards,
  canReadReviewCards,
  canUpdateReviewCards,
  isAdminField,
} from '../src/lib/payload/access'
import { forceReviewOwner } from './hooks/review'
import { schedulerStateFields } from './review-fields'

const cardTypeLabels: Record<ReviewCardType, string> = {
  'gender-and-plural': 'Gender and plural',
  meaning: 'Meaning',
  'principal-parts': 'Principal parts',
}

/**
 * A learner's review cards (spec #15): one per learner, word and card type,
 * each with its FSRS state. Owned by the learner, like the vocabulary: the
 * owner is stamped from the request and only an admin repoints a card.
 * Current state, not editorial content: no drafts.
 */
export const ReviewCards: CollectionConfig = {
  slug: 'review-cards',
  access: {
    admin: canAccessAdminPanel,
    create: canCreateReviewCards,
    delete: canDeleteReviewCards,
    read: canReadReviewCards,
    update: canUpdateReviewCards,
  },
  admin: {
    defaultColumns: ['learner', 'word', 'cardType', 'due', 'stability', 'reps', 'state'],
    description: 'What each learner is asked to recall about a word, with its FSRS state.',
    group: 'Learners',
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'learner',
          type: 'relationship',
          access: { update: isAdminField },
          admin: { description: 'The learner whose card this is. Set from the request.', width: '33%' },
          hasMany: false,
          index: true,
          label: 'Learner',
          maxDepth: 0,
          relationTo: 'users',
          required: true,
        },
        {
          name: 'word',
          type: 'relationship',
          access: { update: isAdminField },
          admin: { width: '33%' },
          hasMany: false,
          index: true,
          label: 'Word',
          maxDepth: 0,
          relationTo: 'words',
          required: true,
        },
        {
          name: 'cardType',
          type: 'select',
          access: { update: isAdminField },
          admin: { description: 'What the card asks.', width: '33%' },
          label: 'Card type',
          options: reviewCardTypes.map((value) => ({ label: cardTypeLabels[value], value })),
          required: true,
        },
      ],
    },
    ...schedulerStateFields({ indexDue: true }),
  ],
  hooks: {
    beforeValidate: [forceReviewOwner],
  },
  indexes: [{ fields: ['learner', 'word', 'cardType'], unique: true }],
}
