import type { CollectionConfig, Field } from 'payload'

import { canAccessAdminPanel, isAdmin, isAdminOrEditor, publishedOrEditorial } from '../src/lib/payload/access'
import {
  contentVersions,
  createBanglaLearnerFields,
  createEnglishLearnerFields,
  createReviewMetadataField,
} from '../src/lib/payload/fields'
import { createBanglaReviewHook } from './hooks/bangla-review'
import { enforceEditorDrafts } from './hooks/content'
import { enforceMemoryHookPublication, markRestoredAsDraft } from './hooks/memory-hooks'

const hookFields = (language: string): Field[] => [
  {
    name: 'keyword',
    type: 'text',
    admin: { description: `A word ${language} speakers know that sounds like the German word.` },
    label: 'Keyword',
  },
  {
    name: 'scene',
    type: 'textarea',
    admin: { description: 'One or two sentences that join the keyword to what the German word means.' },
    label: 'Scene',
  },
]

/**
 * Editors' memory hooks (#86): per word one hook, with a keyword and scene in
 * English and in Bangla and one image for both. Learners of a language see it
 * while they have no hook of their own for the word. Written in Vashabid,
 * never imported, and kept apart from `words`, so a hook does not make a
 * word an edited document (ADR 0001).
 */
export const MemoryHooks: CollectionConfig = {
  slug: 'memory-hooks',
  access: {
    admin: canAccessAdminPanel,
    create: isAdminOrEditor,
    delete: isAdmin,
    read: publishedOrEditorial,
    readVersions: isAdminOrEditor,
    update: isAdminOrEditor,
  },
  admin: {
    defaultColumns: ['word', 'english.keyword', 'bangla.keyword', 'review.banglaStatus', '_status'],
    description:
      'Help to remember a word: a keyword that sounds like it, a scene that joins the keyword to the meaning, and an image. One per word.',
  },
  fields: [
    {
      name: 'word',
      type: 'relationship',
      admin: { description: 'Start with the most frequent nouns for things one can picture.' },
      hasMany: false,
      index: true,
      label: 'Word',
      maxDepth: 0,
      relationTo: 'words',
      required: true,
      unique: true,
    },
    {
      type: 'tabs',
      tabs: [
        { fields: [createEnglishLearnerFields(hookFields('English'))], label: 'English' },
        { fields: [createBanglaLearnerFields(hookFields('Bangla'))], label: 'Bangla' },
      ],
    },
    {
      name: 'image',
      type: 'upload',
      admin: {
        description:
          'Optional, for both languages. The hook can only be published once the image has a license name. A learner can keep this image with a hook of their own.',
      },
      index: true,
      label: 'Image',
      relationTo: 'media',
    },
    {
      ...createReviewMetadataField(['english', 'bangla']),
      admin: {
        description: 'Review flags are independent. Bangla remains hidden publicly until Bangla reviewed is enabled.',
        position: 'sidebar',
      },
    },
  ],
  hooks: {
    beforeOperation: [enforceEditorDrafts, markRestoredAsDraft],
    beforeChange: [createBanglaReviewHook('memory-hooks')],
    beforeValidate: [enforceMemoryHookPublication],
  },
  labels: { plural: 'Memory hooks', singular: 'Memory hook' },
  versions: contentVersions,
}
