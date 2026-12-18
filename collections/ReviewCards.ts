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
import { patternFields, schedulerStateFields } from './review-fields'

const cardTypeLabels: Record<ReviewCardType, string> = {
  collocation: 'Collocation',
  'gender-and-plural': 'Gender and plural',
  meaning: 'Meaning',
  mistake: 'Mistake',
  pattern: 'Pattern',
  phrase: 'Phrase',
  'present-forms': 'Present forms',
  'principal-parts': 'Principal parts',
  question: 'Question (Leben in Deutschland)',
}

const gappedLabels: Record<GappedWord, string> = { partner: 'The partner', word: 'The word' }

const ratingLabels: Record<ReviewRating, string> = { again: 'Again', easy: 'Easy', good: 'Good', hard: 'Hard' }

/**
 * A learner's review cards (spec #15): one per learner, word and card type,
 * each with its FSRS state; a collocation card (#88) is one per learner and
 * word pair (its word and its partner, the lower id first), and a form card
 * (#93) one per learner, word and card type. A pattern card (#94) is about no
 * word but a grammar pattern, one per learner and pattern, and asks with a
 * noun that changes; where it asks for an adjective's ending (#95), with an
 * adjective too. A phrase card (#147) is about an exam phrase, one per learner
 * and phrase; a mistake card about a correction of the learner's own letter,
 * one per learner and correction, with a copy of it. A question card (#152) is about a question of the catalogue
 * "Leben in Deutschland", one per learner and question, and is reviewed in the exam area. The uniques are partial
 * indexes, and the database itself refuses a card with no subject or two
 * (`collections/schema-indexes.ts`). Owned by the learner,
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
    defaultColumns: ['learner', 'word', 'pattern', 'phrase', 'cardType', 'due', 'stability', 'reps', 'state'],
    description: 'What each learner is asked to recall about a word, or a grammar pattern, with its FSRS state.',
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
          // Required, but for a pattern, phrase, mistake or question card, which have none (#94, #147, #152): a condition makes the column nullable.
          admin: { condition: (data) => !['mistake', 'pattern', 'phrase', 'question'].includes(data?.cardType), width: '33%' },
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
    ...patternFields({
      access: { create: isAdminField, update: isAdminField },
      isPattern: (data) => data?.cardType === 'pattern',
      nounDescription: 'The noun the card asks with now. Another is chosen after a right answer.',
    }),
    {
      name: 'phrase',
      type: 'relationship',
      access: { update: isAdminField },
      admin: { condition: (data) => data?.cardType === 'phrase', description: 'The exam phrase the card asks for.' },
      hasMany: false,
      index: true,
      label: 'Exam phrase',
      maxDepth: 0,
      relationTo: 'exam-phrases',
    },
    {
      type: 'row',
      admin: { condition: (data) => data?.cardType === 'question' },
      fields: [
        {
          name: 'question',
          type: 'relationship',
          access: { update: isAdminField },
          admin: { description: 'The catalogue question the card asks (#152).', width: '50%' },
          hasMany: false,
          index: true,
          label: 'Catalogue question',
          maxDepth: 0,
          relationTo: 'lid-questions',
        },
        {
          name: 'known',
          type: 'checkbox',
          admin: { description: 'The learner said "I know this" after answering it right at once: it no longer comes up.', width: '50%' },
          defaultValue: false,
          label: 'Known',
        },
      ],
    },
    {
      name: 'mistake',
      type: 'group',
      access: { update: isAdminField },
      admin: {
        condition: (data) => data?.cardType === 'mistake',
        description: "A copy of the correction the learner made the card from: it stays when the letter is written again.",
      },
      fields: [
        {
          name: 'source',
          type: 'text',
          admin: { description: 'Where the correction is from: letter:<letter id>:<number of the correction, from 0>.', readOnly: true },
          label: 'Source',
        },
        { name: 'passage', type: 'textarea', admin: { description: "The learner's own wrong passage." }, label: 'Passage' },
        { name: 'better', type: 'textarea', label: 'Better version' },
        {
          type: 'row',
          fields: [
            { name: 'whyEnglish', type: 'textarea', admin: { width: '50%' }, label: 'Why (English)' },
            { name: 'whyGerman', type: 'textarea', admin: { width: '50%' }, label: 'Why (simple German)' },
          ],
        },
        { name: 'topic', type: 'relationship', hasMany: false, label: 'Grammar topic', maxDepth: 0, relationTo: 'grammar-topics' },
      ],
      label: 'Correction',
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
          admin: { description: 'The rating given with that sentence, or on a pattern card with its noun.', width: '50%' },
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
