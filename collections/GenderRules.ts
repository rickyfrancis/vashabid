import type { CollectionConfig, Field, FieldAccess } from 'payload'

import {
  canAccessAdminPanel,
  isAdmin,
  isAdminField,
  isAdminOrEditor,
  publishedActiveOrEditorial,
} from '../src/lib/payload/access'
import { contentVersions, createImportBookkeepingFields } from '../src/lib/payload/fields'
import { nounArticles } from '../src/features/words/forms'
import { importedGenderRules } from '../src/lib/worter-import/gender-rules'
import { enforceEditorDrafts } from './hooks/content'
import { createEditedFlagHook } from './hooks/imported'

/** Measured figures and the import key: written only by the Wörter import. */
const writtenByWorterImport: FieldAccess = () => false

function measuredFigure(name: string, label: string, description: string): Field {
  return {
    name,
    type: 'number',
    access: { create: writtenByWorterImport, update: writtenByWorterImport },
    admin: { description: `${description} Measured by Wörter.`, readOnly: true, width: '50%' },
    label,
  }
}

/**
 * Gender rules: endings that predict a noun's gender (-ung → die), with
 * Wörter's measured reliability and exceptions. Imported from Wörter's
 * `gender_rules`, keyed by the ending.
 */
export const GenderRules: CollectionConfig = {
  slug: 'gender-rules',
  access: {
    admin: canAccessAdminPanel,
    create: isAdminOrEditor,
    delete: isAdmin,
    read: publishedActiveOrEditorial,
    readVersions: isAdminOrEditor,
    update: isAdminOrEditor,
  },
  admin: {
    defaultColumns: ['ending', 'article', 'reliability', 'listWords', 'lifecycleStatus', '_status'],
    description: 'Endings that predict a noun’s gender, with how reliably they do and their exceptions.',
    useAsTitle: 'ending',
  },
  defaultSort: ['-listWords', 'ending'],
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'ending',
          type: 'text',
          admin: { description: 'The ending, with a hyphen (-ung).', width: '50%' },
          index: true,
          label: 'Ending',
          required: true,
        },
        {
          name: 'article',
          type: 'select',
          admin: { description: 'The gender the ending predicts, as its article.', width: '50%' },
          label: 'Article (gender)',
          options: [...nounArticles],
          required: true,
        },
      ],
    },
    {
      name: 'examples',
      type: 'text',
      admin: { description: 'Nouns that follow the rule, comma-separated.' },
      label: 'Examples',
    },
    {
      name: 'exceptionsExample',
      type: 'text',
      admin: { description: 'Nouns with the ending but another gender, comma-separated.' },
      label: 'Exceptions',
    },
    {
      name: 'note',
      type: 'textarea',
      admin: { description: 'What kind of nouns the ending forms (nouns from verbs, diminutives…).' },
      label: 'Note',
    },
    {
      name: 'listedOnWikipedia',
      type: 'checkbox',
      admin: {
        description: 'Wikipedia’s “Grammatical gender in German” lists this rule.',
      },
      defaultValue: false,
      label: 'Listed on Wikipedia',
    },
    {
      type: 'collapsible',
      admin: { initCollapsed: false },
      fields: [
        {
          type: 'row',
          fields: [
            measuredFigure(
              'reliability',
              'Reliability',
              'Share of the nouns with this ending (in a list of about 85,000) that have its gender.',
            ),
            measuredFigure('nouns', 'Nouns measured', 'Nouns with this ending in that list.'),
            measuredFigure(
              'typeReliability',
              'Reliability by word family',
              'The same share, counting each word family once.',
            ),
            measuredFigure('families', 'Word families', 'Word families with this ending.'),
            measuredFigure(
              'familyExceptions',
              'Exceptions among families',
              'Word families with this ending but another gender.',
            ),
            measuredFigure('listWords', 'List words', 'Wörter list words with this ending.'),
            measuredFigure(
              'listWordExceptions',
              'Exceptions among list words',
              'Wörter list words with this ending but another gender.',
            ),
          ],
        },
      ],
      label: 'Measured figures',
    },
    {
      type: 'collapsible',
      admin: { initCollapsed: false, position: 'sidebar' },
      fields: [
        {
          name: 'lifecycleStatus',
          type: 'select',
          access: { create: isAdminField, update: isAdminField },
          admin: {
            description:
              'Archive instead of deleting: an archived rule disappears from public pages while nouns keep their link.',
          },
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
            description: 'The ending as Wörter has it: how the Wörter import recognises this rule.',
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
    beforeChange: [createEditedFlagHook(importedGenderRules)],
    beforeOperation: [enforceEditorDrafts],
  },
  versions: contentVersions,
}
