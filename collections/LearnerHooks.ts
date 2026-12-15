import type { CollectionConfig } from 'payload'

import { MAX_KEYWORD_LENGTH, MAX_SCENE_LENGTH } from '../src/features/memory-hooks/limits'
import {
  canAccessAdminPanel,
  canCreateLearnerHooks,
  canDeleteLearnerHooks,
  canReadLearnerHooks,
  canUpdateLearnerHooks,
  isAdminField,
} from '../src/lib/payload/access'
import { learnerField } from './grammar-path-fields'
import { forceLearnerOwner } from './hooks/grammar-path'
import { requireVocabularyWord, trimHookText } from './hooks/learner-hooks'

/**
 * Learners' own memory hooks (#86): one per learner and word, private to the
 * learner, who writes, changes and removes it. The owner is stamped from the
 * request, and the rules hold for every way in (the site and the API): the
 * word is in the learner's vocabulary, and keyword and scene are trimmed
 * plain text. The image is never the learner's: `keepEditorsImage` only says
 * whether the word's editors' image shows with the hook. Current state, not
 * editorial content: no drafts.
 */
export const LearnerHooks: CollectionConfig = {
  slug: 'learner-hooks',
  access: {
    admin: canAccessAdminPanel,
    create: canCreateLearnerHooks,
    delete: canDeleteLearnerHooks,
    read: canReadLearnerHooks,
    update: canUpdateLearnerHooks,
  },
  admin: {
    defaultColumns: ['learner', 'word', 'keyword', 'updatedAt'],
    description: 'Memory hooks learners wrote for themselves. Each is private to its learner.',
    group: 'Learners',
  },
  fields: [
    learnerField,
    {
      name: 'word',
      type: 'relationship',
      access: { update: isAdminField },
      admin: { description: "A word in the learner's vocabulary." },
      hasMany: false,
      index: true,
      label: 'Word',
      maxDepth: 0,
      relationTo: 'words',
      required: true,
    },
    {
      name: 'keyword',
      type: 'text',
      admin: { description: "A word from the learner's own language that sounds like the German word." },
      hooks: { beforeValidate: [trimHookText] },
      label: 'Keyword',
      maxLength: MAX_KEYWORD_LENGTH,
      required: true,
    },
    {
      name: 'scene',
      type: 'textarea',
      admin: { description: 'What joins the keyword to the meaning.' },
      hooks: { beforeValidate: [trimHookText] },
      label: 'Scene',
      maxLength: MAX_SCENE_LENGTH,
    },
    {
      name: 'keepEditorsImage',
      type: 'checkbox',
      admin: { description: "Show the image of the word's editors' hook with this one." },
      defaultValue: false,
      label: "Keep the editors' image",
    },
  ],
  hooks: {
    beforeValidate: [forceLearnerOwner, requireVocabularyWord],
  },
  indexes: [{ fields: ['learner', 'word'], unique: true }],
  labels: { plural: "Learners' memory hooks", singular: "Learner's memory hook" },
}
