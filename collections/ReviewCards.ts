import type { CollectionConfig } from 'payload'

import { reviewCardTypes, type GappedWord, type ReviewCardType } from '../src/features/learning/review-types'
import { reviewRatings, type ReviewRating } from '../src/features/learning/scheduler'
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
  collocation: 'Collocation',
  'gender-and-plural': 'Gender and plural',
  meaning: 'Meaning',
  'present-forms': 'Present forms',
  'principal-parts': 'Principal parts',
}

const gappedLabels: Record<GappedWord, string> = { partner: 'The partner', word: 'The word' }

const ratingLabels: Record<ReviewRating, string> = { again: 'Again', easy: 'Easy', good: 'Good', hard: 'Hard' }

/**
 * A learner's review cards (spec #15): one per learner, word and card type,
 * each with its FSRS state; a collocation card (#88) is one per learner and
 * word pair (its word and its partner, the lower id first), and a form card
 * (#93) one per learner, word and card type. The uniques are
 * partial indexes (`collections/schema-indexes.ts`). Owned by the learner,
 * like the vocabulary: the owner is stamped from the request and only an
 * admin repoints a card. Current state, not editorial content: no drafts.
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
    {
      type: 'row',
      fields: [
        {
          name: 'partner',
          type: 'relationship',
          access: { update: isAdminField },
          admin: {
            condition: (data) => data?.cardType === 'collocation',
            description: "A collocation card's other word: the pair is the word and its partner.",
            width: '50%',
          },
          hasMany: false,
          label: 'Partner',
          maxDepth: 0,
          relationTo: 'words',
        },
        {
          name: 'gapped',
          type: 'select',
          access: { update: isAdminField },
          admin: {
            condition: (data) => data?.cardType === 'collocation',
            description: 'Which word of the pair the card gaps.',
            width: '50%',
          },
          label: 'Gapped word',
          options: (['word', 'partner'] as const).map((value) => ({ label: gappedLabels[value], value })),
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'lastExample',
          type: 'relationship',
          admin: {
            description:
              'With shared-sentence cards on: the sentence a meaning card showed at its last answer. After a successful answer the next one is another.',
            width: '50%',
          },
          hasMany: false,
          label: 'Last sentence shown',
          maxDepth: 0,
          relationTo: 'examples',
        },
        {
          name: 'lastRating',
          type: 'select',
          admin: { description: 'The rating given with that sentence.', width: '50%' },
          label: 'Last rating',
          options: reviewRatings.map((value) => ({ label: ratingLabels[value], value })),
        },
      ],
    },
    ...schedulerStateFields({ indexDue: true }),
  ],
  hooks: {
    beforeValidate: [forceReviewOwner],
  },
}
