import type { CollectionConfig } from 'payload'

import { reviewRatings, type ReviewRating } from '../src/features/learning/scheduler'
import {
  canAccessAdminPanel,
  canCreateReviewLogs,
  canReadReviewLogs,
  nobody,
} from '../src/lib/payload/access'
import { forceReviewOwner, requireOwnCard } from './hooks/review'
import { patternFields, schedulerStateFields } from './review-fields'

const ratingLabels: Record<ReviewRating, string> = {
  again: 'Again',
  easy: 'Easy',
  good: 'Good',
  hard: 'Hard',
}

/**
 * The review log (spec #15): every answer to a review card, with its rating,
 * its time and the card's FSRS state before and after. Append-only: a learner
 * adds and reads their own entries; nobody changes or removes one (deleting
 * an account removes its log through `removeAccountData`). The unique card +
 * review number index logs each review of a card once, so a double submit
 * can never log twice.
 */
export const ReviewLogs: CollectionConfig = {
  slug: 'review-logs',
  access: {
    admin: canAccessAdminPanel,
    create: canCreateReviewLogs,
    delete: nobody,
    read: canReadReviewLogs,
    update: nobody,
  },
  admin: {
    defaultColumns: ['learner', 'word', 'pattern', 'card', 'rating', 'reviewedAt'],
    description: 'Every review answer with the FSRS state before and after it. Read-only.',
    group: 'Learners',
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'learner',
          type: 'relationship',
          admin: { width: '33%' },
          hasMany: false,
          index: true,
          label: 'Learner',
          maxDepth: 0,
          relationTo: 'users',
          required: true,
        },
        {
          name: 'card',
          type: 'relationship',
          admin: { width: '33%' },
          hasMany: false,
          index: true,
          label: 'Review card',
          maxDepth: 0,
          relationTo: 'review-cards',
          required: true,
        },
        {
          name: 'word',
          type: 'relationship',
          // Required, but for a pattern card's answer (#94), which names its pattern and noun instead.
          admin: { condition: (data) => !data?.pattern, description: "The card's word.", width: '33%' },
          hasMany: false,
          index: true,
          label: 'Word',
          maxDepth: 0,
          relationTo: 'words',
          required: true,
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'rating',
          type: 'select',
          admin: { width: '33%' },
          label: 'Rating',
          options: reviewRatings.map((value) => ({ label: ratingLabels[value], value })),
          required: true,
        },
        {
          name: 'reviewedAt',
          type: 'date',
          admin: { date: { pickerAppearance: 'dayAndTime' }, width: '33%' },
          index: true,
          label: 'Reviewed at',
          required: true,
        },
        {
          name: 'reviewNumber',
          type: 'number',
          admin: { description: "Which of the card's reviews this was (1 for the first).", width: '33%' },
          label: 'Review number',
          min: 1,
          required: true,
        },
      ],
    },
    ...patternFields({
      isPattern: (data) => Boolean(data?.pattern),
      nounDescription: 'The noun the pattern card asked with.',
    }),
    {
      name: 'example',
      type: 'relationship',
      admin: {
        description: 'The sentence the card showed, with shared-sentence cards on (#88): the sibling rule reads the day’s.',
      },
      hasMany: false,
      label: 'Sentence shown',
      maxDepth: 0,
      relationTo: 'examples',
    },
    {
      name: 'before',
      type: 'group',
      fields: schedulerStateFields(),
      label: 'FSRS state before',
    },
    {
      name: 'after',
      type: 'group',
      fields: schedulerStateFields(),
      label: 'FSRS state after',
    },
  ],
  hooks: {
    beforeChange: [requireOwnCard],
    beforeValidate: [forceReviewOwner],
  },
  indexes: [{ fields: ['card', 'reviewNumber'], unique: true }],
}
