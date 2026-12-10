import type { CollectionConfig, FieldAccess, TextFieldSingleValidation } from 'payload'

import {
  canAccessAdminPanel,
  isAdmin,
  isAdminField,
  isAdminOrEditor,
  publishedActiveOrEditorial,
} from '../src/lib/payload/access'
import { contentVersions, createImportBookkeepingFields } from '../src/lib/payload/fields'
import { cefrLevels } from '../src/lib/content/cefr'
import {
  gradedInputAccounts,
  gradedInputKinds,
  gradedInputLevelBy,
  gradedInputMaintained,
  gradedInputTranscripts,
  importedGradedInputLinks,
} from '../src/lib/worter-import/graded-input-links'
import { enforceEditorDrafts } from './hooks/content'
import { createEditedFlagHook } from './hooks/imported'

/** The import key: written only by the Wörter import (`overrideAccess`). */
const writtenByWorterImport: FieldAccess = () => false

export const gradedInputLinkLifecycleStatuses = ['active', 'archived'] as const

const optionsOf = (values: readonly string[], labels: Record<string, string> = {}) =>
  values.map((value) => ({ label: labels[value] ?? value[0].toUpperCase() + value.slice(1), value }))

/** The graded-input page renders these as links: only web links (no `javascript:` or bare hosts). */
const validateWebLink: TextFieldSingleValidation = (value) => {
  if (value === null || value === undefined || value === '') return true
  try {
    const { protocol } = new URL(value)
    if (protocol === 'https:' || protocol === 'http:') return true
  } catch {
    // Not a URL at all.
  }
  return 'Enter a web link starting with https:// or http://.'
}

const cefrLevelField = (name: 'max' | 'min', label: string) =>
  ({
    name,
    type: 'select',
    admin: { width: '50%' },
    label,
    options: optionsOf(cefrLevels, Object.fromEntries(cefrLevels.map((level) => [level, level]))),
    required: true,
  }) as const

/**
 * Graded-input links (#34): free graded news, videos, podcasts and readers,
 * with their CEFR range, kind, transcript and the batch each fits from.
 * Imported from Wörter's `input_links`, keyed by Wörter's text id; published
 * as reviewed (ADR 0005).
 */
export const GradedInputLinks: CollectionConfig = {
  slug: 'graded-input-links',
  access: {
    admin: canAccessAdminPanel,
    create: isAdminOrEditor,
    delete: isAdmin,
    read: publishedActiveOrEditorial,
    readVersions: isAdminOrEditor,
    update: isAdminOrEditor,
  },
  admin: {
    defaultColumns: ['name', 'publisher', 'batches.from', 'kinds', 'lifecycleStatus', '_status'],
    description:
      'Free graded input (slow news, learner videos, podcasts, easy readers) with the batch from which each fits, in Wörter’s order.',
    listSearchableFields: ['name', 'publisher'],
    useAsTitle: 'name',
  },
  defaultSort: 'order',
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'name', type: 'text', admin: { width: '50%' }, label: 'Name', required: true },
        { name: 'publisher', type: 'text', admin: { width: '50%' }, label: 'Publisher', required: true },
      ],
    },
    {
      name: 'url',
      type: 'text',
      admin: { description: 'The source’s page. It opens in a new tab.' },
      label: 'Link',
      required: true,
      validate: validateWebLink,
    },
    {
      name: 'description',
      type: 'textarea',
      admin: { description: 'What the source offers, in English.' },
      label: 'Description',
      required: true,
    },
    {
      name: 'kinds',
      type: 'select',
      admin: { description: 'What the source offers, main kind first.' },
      hasMany: true,
      label: 'Kind',
      options: optionsOf(gradedInputKinds),
      required: true,
    },
    {
      name: 'batches',
      type: 'group',
      admin: { description: 'The batches the source fits: from the first, until it gets too easy.' },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'from',
              type: 'number',
              admin: { width: '50%' },
              index: true,
              label: 'From batch',
              min: 1,
              required: true,
            },
            {
              name: 'until',
              type: 'number',
              admin: { description: 'Empty for the hardest sources.', width: '50%' },
              label: 'Until batch',
              min: 1,
            },
          ],
        },
      ],
      label: 'Batches',
    },
    {
      name: 'cefr',
      type: 'group',
      fields: [{ type: 'row', fields: [cefrLevelField('min', 'From level'), cefrLevelField('max', 'To level')] }],
      label: 'CEFR range',
    },
    {
      type: 'row',
      fields: [
        {
          name: 'levelBy',
          type: 'select',
          admin: { description: 'Who rated the CEFR range.', width: '50%' },
          label: 'Level by',
          options: optionsOf(gradedInputLevelBy, { estimate: 'Wörter’s estimate', publisher: 'The publisher' }),
          required: true,
        },
        {
          name: 'transcript',
          type: 'select',
          admin: { width: '50%' },
          label: 'Transcript',
          options: optionsOf(gradedInputTranscripts, {
            full: 'Full transcript',
            none: 'No transcript',
            paid: 'For paying members',
            subtitles: 'Subtitles',
          }),
          required: true,
        },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'free', type: 'checkbox', admin: { width: '33%' }, defaultValue: true, label: 'Free' },
        {
          name: 'account',
          type: 'select',
          admin: { width: '33%' },
          label: 'Account',
          options: optionsOf(gradedInputAccounts, { none: 'Not needed', optional: 'Optional' }),
          required: true,
        },
        {
          name: 'maintained',
          type: 'select',
          admin: { width: '34%' },
          label: 'Maintained',
          options: optionsOf(gradedInputMaintained, { active: 'Still growing', complete: 'Complete' }),
          required: true,
        },
      ],
    },
    {
      name: 'licenseNote',
      type: 'textarea',
      admin: { description: 'Who owns the content and on what terms it may be used or linked.' },
      label: 'License note',
      required: true,
    },
    {
      type: 'row',
      fields: [
        {
          name: 'termsUrl',
          type: 'text',
          admin: { width: '50%' },
          label: 'Terms link',
          validate: validateWebLink,
        },
        {
          name: 'checkedDate',
          type: 'date',
          admin: { date: { pickerAppearance: 'dayOnly' }, description: 'When the link was last checked.', width: '25%' },
          label: 'Checked',
        },
        {
          name: 'order',
          type: 'number',
          admin: { description: 'Position in the list; the graded-input page follows it.', width: '25%' },
          index: true,
          label: 'Order',
          min: 0,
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
          admin: {
            description: 'Archive instead of deleting: archived links disappear from the graded-input page.',
          },
          defaultValue: 'active',
          index: true,
          label: 'Public lifecycle',
          options: optionsOf(gradedInputLinkLifecycleStatuses),
          required: true,
        },
        {
          name: 'importKey',
          type: 'text',
          access: { create: writtenByWorterImport, update: writtenByWorterImport },
          admin: {
            description: 'Wörter’s id of the link: how the Wörter import recognises it. Empty for links added in Vashabid.',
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
    beforeChange: [createEditedFlagHook(importedGradedInputLinks)],
    beforeOperation: [enforceEditorDrafts],
  },
  labels: { plural: 'Graded-input links', singular: 'Graded-input link' },
  versions: contentVersions,
}
