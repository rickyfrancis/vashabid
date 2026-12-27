import type { CollectionConfig, FieldAccess, NumberFieldSingleValidation } from 'payload'

import {
  canAccessAdminPanel,
  isAdmin,
  isAdminField,
  isAdminOrEditor,
  publishedActiveOrEditorial,
} from '../src/lib/payload/access'
import {
  contentVersions,
  createBanglaLearnerFields,
  createEnglishLearnerFields,
  createImportBookkeepingFields,
  createReviewMetadataField,
  createSlugField,
  createSourceMetadataField,
} from '../src/lib/payload/fields'
import {
  validateTopicTagParent,
} from './hooks/topicTags'
import { createBanglaReviewHook } from './hooks/bangla-review'
import { enforceEditorDrafts } from './hooks/content'
import { createEditedFlagHook } from './hooks/imported'
import { importedTopicTags } from '../src/lib/worter-import/topic-tags'

/** The import key: written only by the Wörter import (`overrideAccess`). */
const writtenByWorterImport: FieldAccess = () => false

export const topicTagLifecycleStatuses = ['active', 'archived'] as const

export const validateSortOrder: NumberFieldSingleValidation = (value) =>
  value === null || value === undefined ||
  (Number.isInteger(value) && value >= 0)
    ? true
    : 'Sort order must be a non-negative integer.'

export const TopicTags: CollectionConfig = {
  slug: 'topic-tags',
  access: {
    admin: canAccessAdminPanel,
    create: isAdminOrEditor,
    delete: isAdmin,
    read: publishedActiveOrEditorial,
    readVersions: isAdminOrEditor,
    update: isAdminOrEditor,
  },
  admin: {
    defaultColumns: ['name', 'parent', 'sortOrder', 'review.banglaStatus', '_status'],
    useAsTitle: 'name',
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      label: 'German name',
      required: true,
    },
    createSlugField({ sourceField: 'name' }),
    createEnglishLearnerFields([
      {
        name: 'description',
        type: 'textarea',
        required: true,
      },
      {
        name: 'name',
        type: 'text',
        admin: { description: 'The topic’s English name (Food & drink).' },
        label: 'English name',
      },
    ]),
    createBanglaLearnerFields([
      {
        name: 'description',
        type: 'textarea',
      },
    ]),
    {
      name: 'parent',
      type: 'relationship',
      filterOptions: ({ id }) =>
        id === undefined
          ? true
          : {
              id: {
                not_equals: id,
              },
            },
      label: 'Parent tag',
      maxDepth: 1,
      relationTo: 'topic-tags',
      validate: validateTopicTagParent,
    },
    {
      name: 'sortOrder',
      type: 'number',
      admin: {
        position: 'sidebar',
      },
      defaultValue: 0,
      label: 'Sort order',
      required: true,
      validate: validateSortOrder,
    },
    {
      type: 'collapsible',
      admin: { initCollapsed: true, position: 'sidebar' },
      fields: [
        {
          name: 'lifecycleStatus',
          type: 'select',
          access: { create: isAdminField, update: isAdminField },
          admin: {
            description: 'Archive instead of deleting: archived tags disappear from public pages; words keep them.',
          },
          defaultValue: 'active',
          index: true,
          label: 'Public lifecycle',
          options: topicTagLifecycleStatuses.map((status) => ({
            label: status[0].toUpperCase() + status.slice(1),
            value: status,
          })),
          required: true,
        },
        {
          name: 'importKey',
          type: 'text',
          access: { create: writtenByWorterImport, update: writtenByWorterImport },
          admin: {
            description:
              'Wörter’s topic id: how the Wörter import recognises this tag. A tag written in Vashabid takes it when a Wörter topic has its German name. Empty for tags only Vashabid has.',
            readOnly: true,
          },
          index: true,
          label: 'Import key',
          unique: true,
        },
        ...createImportBookkeepingFields(),
      ],
      label: 'Wörter import',
    },
    createReviewMetadataField(['german', 'english', 'bangla']),
    createSourceMetadataField(),
  ],
  hooks: {
    beforeChange: [createEditedFlagHook(importedTopicTags), createBanglaReviewHook('topic-tags')],
    beforeOperation: [enforceEditorDrafts],
  },
  versions: contentVersions,
}
