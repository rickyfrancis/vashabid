import type { CollectionConfig, FieldAccess, TextFieldSingleValidation } from 'payload'

import {
  canAccessAdminPanel,
  isAdmin,
  isAdminField,
  isAdminOrEditor,
  publishedActiveOrEditorial,
} from '../src/lib/payload/access'
import { contentVersions, createImportBookkeepingFields } from '../src/lib/payload/fields'
import {
  grammarMistakeRelevances,
  grammarMistakeSources,
  importedGrammarMistakes,
} from '../src/lib/worter-import/grammar-mistakes'
import { enforceEditorDrafts } from './hooks/content'
import { createEditedFlagHook } from './hooks/imported'

/** The import key: written only by the Wörter import (`overrideAccess`). */
const writtenByWorterImport: FieldAccess = () => false

/** The pages render the link: only https links. */
export const validateHttpsLink: TextFieldSingleValidation = (value) => {
  if (value === null || value === undefined || value === '') return true
  try {
    if (new URL(value).protocol === 'https:') return true
  } catch {
    // Not a URL at all.
  }
  return 'Enter a link starting with https://.'
}

const relevanceLabels: Record<(typeof grammarMistakeRelevances)[number], string> = {
  abbreviation: 'Abbreviation',
  advanced: 'Advanced',
  idiom: 'Idiom',
  learner: 'Learner',
  loanword: 'Loanword',
  'proper-name': 'Proper name',
  'rare-word': 'Rare word',
  'spelling-rule': 'Spelling rule',
  style: 'Style',
  typo: 'Typo',
  vocabulary: 'Vocabulary (confusable words)',
}

/**
 * Grammar mistakes (#33): common mistakes with the wrong sentence, its
 * correction and an English message, linked to a grammar topic, and the
 * right and confused words of a vocabulary mistake (*schon* / *schön*).
 * Imported from Wörter's `grammar_mistakes` and `grammar_mistake_words`,
 * keyed by Wörter's id; published as reviewed (ADR 0005).
 */
export const GrammarMistakes: CollectionConfig = {
  slug: 'grammar-mistakes',
  access: {
    admin: canAccessAdminPanel,
    create: isAdminOrEditor,
    delete: isAdmin,
    read: publishedActiveOrEditorial,
    readVersions: isAdminOrEditor,
    update: isAdminOrEditor,
  },
  admin: {
    defaultColumns: ['title', 'wrong', 'topic', 'relevance', 'learnerRelevant', 'lifecycleStatus', '_status'],
    description:
      'Common mistakes: the wrong sentence, its correction and an English message, on their grammar topic and on the pages of the words a learner confuses.',
    listSearchableFields: ['title', 'wrong', 'correction', 'ruleId'],
    useAsTitle: 'title',
  },
  defaultSort: 'importKey',
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'title', type: 'text', admin: { width: '50%' }, label: 'Title' },
        {
          name: 'topic',
          type: 'relationship',
          admin: { description: 'The grammar topic whose page shows the mistake.', width: '50%' },
          index: true,
          label: 'Grammar topic',
          relationTo: 'grammar-topics',
        },
      ],
    },
    {
      name: 'wrong',
      type: 'textarea',
      admin: { description: 'The wrong sentence, the wrong part in [brackets].' },
      label: 'Wrong',
    },
    {
      type: 'row',
      fields: [
        {
          name: 'correction',
          type: 'text',
          admin: { description: 'What replaces the bracketed part.', width: '50%' },
          label: 'Correction',
        },
        {
          name: 'correct',
          type: 'textarea',
          admin: { description: 'The whole sentence corrected, if given.', width: '50%' },
          label: 'Correct sentence',
        },
      ],
    },
    {
      name: 'englishMessage',
      type: 'textarea',
      admin: { description: 'What learners read: why it is wrong, in English.' },
      label: 'English message',
    },
    { name: 'germanMessage', type: 'textarea', label: 'German message' },
    {
      name: 'words',
      type: 'group',
      admin: {
        description:
          'A vocabulary mistake’s words: each word page lists the mistake, linked to the other word (schon ↔ schön).',
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'right',
              type: 'relationship',
              admin: { description: 'The words that are right in it.', width: '50%' },
              hasMany: true,
              index: true,
              label: 'Right words',
              relationTo: 'words',
            },
            {
              name: 'confused',
              type: 'relationship',
              admin: { description: 'The words learners use by mistake.', width: '50%' },
              hasMany: true,
              index: true,
              label: 'Confused words',
              relationTo: 'words',
            },
          ],
        },
      ],
      label: 'Confusable words',
    },
    {
      type: 'row',
      fields: [
        {
          name: 'learnerRelevant',
          type: 'checkbox',
          admin: { description: 'Shown on its grammar topic’s page.', width: '25%' },
          defaultValue: false,
          index: true,
          label: 'Learner-relevant',
        },
        {
          name: 'relevance',
          type: 'select',
          admin: { width: '25%' },
          index: true,
          label: 'Relevance',
          options: grammarMistakeRelevances.map((value) => ({ label: relevanceLabels[value], value })),
          required: true,
        },
        {
          name: 'source',
          type: 'select',
          admin: { width: '25%' },
          label: 'Source',
          options: [
            { label: 'LanguageTool', value: grammarMistakeSources[0] },
            { label: 'Wörter', value: grammarMistakeSources[1] },
          ],
          required: true,
        },
        { name: 'ruleId', type: 'text', admin: { width: '25%' }, label: 'Rule id' },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'category', type: 'text', admin: { width: '50%' }, label: 'Category' },
        {
          name: 'link',
          type: 'text',
          admin: { description: 'The rule’s page (https).', width: '50%' },
          label: 'Link',
          validate: validateHttpsLink,
        },
      ],
    },
    {
      type: 'collapsible',
      admin: { initCollapsed: false, position: 'sidebar' },
      fields: [
        {
          name: 'lifecycleStatus',
          type: 'select',
          access: { create: isAdminField, update: isAdminField },
          admin: { description: 'Archive instead of deleting: an archived mistake disappears from the pages.' },
          defaultValue: 'active',
          index: true,
          label: 'Public lifecycle',
          options: [
            { label: 'Active', value: 'active' },
            { label: 'Archived', value: 'archived' },
          ],
          required: true,
        },
        {
          name: 'importKey',
          type: 'text',
          access: { create: writtenByWorterImport, update: writtenByWorterImport },
          admin: {
            description: 'Wörter’s id of the mistake: how the Wörter import recognises it. Empty for mistakes added in Vashabid.',
            readOnly: true,
          },
          index: true,
          label: 'Import key',
          unique: true,
        },
        ...createImportBookkeepingFields(),
      ],
      label: 'Review and publishing',
    },
  ],
  hooks: {
    beforeChange: [createEditedFlagHook(importedGrammarMistakes)],
    beforeOperation: [enforceEditorDrafts],
  },
  labels: { plural: 'Grammar mistakes', singular: 'Grammar mistake' },
  versions: contentVersions,
}
