import type { CollectionConfig, FieldAccess } from 'payload'

import { addedHowValues, type AddedHow } from '../src/features/learning/types'
import {
  canAccessAdminPanel,
  canCreateVocabulary,
  canDeleteVocabulary,
  canReadVocabulary,
  canUpdateVocabulary,
  isAdminField,
} from '../src/lib/payload/access'
import { forceVocabularyOwner, stampAddedAt } from './hooks/vocabulary'

const addedHowLabels: Record<AddedHow, string> = {
  'added-from-page': 'Added from a page',
  'batch-path': 'Batch path',
  'exam-path': 'Exam path',
  'starting-batch': 'Starting batch',
}

/** Set by the Wörter import when it archives the word (#41); no learner writes it. */
const writtenBySystem: FieldAccess = isAdminField

/**
 * A learner's vocabulary (spec #15): one entry per learner and word, however
 * the word was added. Owned by the learner, like the learner profile: the
 * owner is stamped from the request, and the unique index on learner and word
 * keeps one entry per word. Current state, not editorial content: no drafts.
 */
export const Vocabulary: CollectionConfig = {
  slug: 'vocabulary',
  access: {
    admin: canAccessAdminPanel,
    create: canCreateVocabulary,
    delete: canDeleteVocabulary,
    read: canReadVocabulary,
    update: canUpdateVocabulary,
  },
  admin: {
    defaultColumns: ['learner', 'word', 'addedHow', 'known', 'retired', 'addedAt'],
    description:
      'Every word a learner is learning, has learnt or knows, however it was added. Learners own their own entries.',
    group: 'Learners',
  },
  fields: [
    {
      name: 'learner',
      type: 'relationship',
      access: { update: isAdminField },
      admin: { description: 'The learner whose vocabulary this is. Set from the request.' },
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
      hasMany: false,
      index: true,
      label: 'Word',
      maxDepth: 0,
      relationTo: 'words',
      required: true,
    },
    {
      name: 'addedHow',
      type: 'select',
      admin: { description: 'How the word came into the vocabulary.' },
      label: 'Added how',
      options: addedHowValues.map((value) => ({ label: addedHowLabels[value], value })),
      required: true,
    },
    {
      name: 'known',
      type: 'checkbox',
      admin: { description: 'A known word counts as learnt and never comes up for review.' },
      defaultValue: false,
      label: 'Known',
    },
    {
      name: 'retired',
      type: 'checkbox',
      access: { create: writtenBySystem, update: writtenBySystem },
      admin: { description: 'A later Wörter import archived the word.', readOnly: true },
      defaultValue: false,
      label: 'Retired',
    },
    {
      name: 'addedAt',
      type: 'date',
      admin: { date: { pickerAppearance: 'dayAndTime' }, readOnly: true },
      index: true,
      label: 'Added at',
      required: true,
    },
  ],
  hooks: {
    beforeValidate: [forceVocabularyOwner, stampAddedAt],
  },
  indexes: [{ fields: ['learner', 'word'], unique: true }],
}
