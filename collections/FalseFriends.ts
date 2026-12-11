import type { CollectionConfig } from 'payload'

import {
  canAccessAdminPanel,
  isAdmin,
  isAdminOrEditor,
  publishedActiveOrEditorial,
} from '../src/lib/payload/access'
import { contentVersions } from '../src/lib/payload/fields'
import { importedFalseFriends } from '../src/lib/worter-import/false-friends'
import { enforceEditorDrafts } from './hooks/content'
import { createEditedFlagHook } from './hooks/imported'
import { importedSidebar } from './imported-sidebar'

/**
 * False friends (#33): German words that look like English ones but mean
 * something else (*also* = so, not "also"), listed on the false friends page.
 * Imported from Wörter's `false_friends`, keyed by the German word;
 * published as reviewed (ADR 0005).
 */
export const FalseFriends: CollectionConfig = {
  slug: 'false-friends',
  access: {
    admin: canAccessAdminPanel,
    create: isAdminOrEditor,
    delete: isAdmin,
    read: publishedActiveOrEditorial,
    readVersions: isAdminOrEditor,
    update: isAdminOrEditor,
  },
  admin: {
    defaultColumns: ['german', 'means', 'notMeans', 'word', 'lifecycleStatus', '_status'],
    description: 'German words that look like English ones but mean something else, on the false friends page.',
    listSearchableFields: ['german', 'means', 'notMeans'],
    useAsTitle: 'german',
  },
  defaultSort: 'german',
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'german', type: 'text', admin: { width: '50%' }, index: true, label: 'German', required: true },
        {
          name: 'word',
          type: 'relationship',
          admin: { description: 'The list word it is, linked from the false friends page.', width: '50%' },
          label: 'Word',
          relationTo: 'words',
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'means',
          type: 'text',
          admin: { description: 'What it means, in English.', width: '50%' },
          label: 'Means',
        },
        {
          name: 'notMeans',
          type: 'text',
          admin: { description: 'The English look-alike it does not mean.', width: '50%' },
          label: 'Does not mean',
        },
      ],
    },
    {
      name: 'englishWordGerman',
      type: 'text',
      admin: { description: 'The German for what the English look-alike means (also → auch).' },
      label: 'The English word in German',
    },
    { name: 'example', type: 'textarea', label: 'Example' },
    importedSidebar({
      archived: 'an archived false friend disappears from the false friends page.',
      importKey: 'The German word: how the Wörter import recognises it. Empty for false friends added in Vashabid.',
    }),
  ],
  hooks: {
    beforeChange: [createEditedFlagHook(importedFalseFriends)],
    beforeOperation: [enforceEditorDrafts],
  },
  labels: { plural: 'False friends', singular: 'False friend' },
  versions: contentVersions,
}
