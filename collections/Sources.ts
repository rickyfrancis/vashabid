import type { CollectionConfig, FieldAccess } from 'payload'

import {
  canAccessAdminPanel,
  isAdmin,
  isAdminField,
  isAdminOrEditor,
  publishedActiveOrEditorial,
} from '../src/lib/payload/access'
import { contentVersions, createImportBookkeepingFields } from '../src/lib/payload/fields'
import { importedSources } from '../src/lib/worter-import/sources'
import { enforceEditorDrafts } from './hooks/content'
import { createEditedFlagHook } from './hooks/imported'
import { validateHttpsLink } from './words/pronunciation'

/** The import key: written only by the Wörter import (`overrideAccess`). */
const writtenByWorterImport: FieldAccess = () => false

/**
 * Sources (#97, ADR 0007): the outside works Wörter's content comes from or
 * was checked against, which the sources page credits. Imported from Wörter's
 * `sources`, without its own texts. What Vashabid uses a source for is
 * described in the messages, by the source's key.
 */
export const Sources: CollectionConfig = {
  slug: 'sources',
  access: {
    admin: canAccessAdminPanel,
    create: isAdminOrEditor,
    delete: isAdmin,
    read: publishedActiveOrEditorial,
    readVersions: isAdminOrEditor,
    update: isAdminOrEditor,
  },
  admin: {
    defaultColumns: ['name', 'license', 'order', 'lifecycleStatus', '_status'],
    description:
      'The outside sources of Vashabid’s German content, credited on the public sources page. Their licenses require it, so change a credit only to make it more exact.',
    listSearchableFields: ['name', 'attribution', 'license'],
    useAsTitle: 'name',
  },
  defaultSort: 'order',
  fields: [
    { name: 'name', type: 'text', label: 'Name', required: true },
    {
      name: 'url',
      type: 'text',
      admin: { description: 'The source’s page, which its name links to.' },
      label: 'Link',
      validate: validateHttpsLink,
    },
    {
      name: 'license',
      type: 'textarea',
      admin: {
        description:
          'The license as the source gives it, such as CC BY-SA 4.0. Creative Commons and GNU licenses in the text link to their deed.',
      },
      label: 'License',
    },
    {
      name: 'attribution',
      type: 'textarea',
      admin: { description: 'Who to credit: the authors, project or publication.' },
      label: 'Attribution',
    },
    {
      name: 'order',
      type: 'number',
      admin: { description: 'Position on the sources page.' },
      index: true,
      label: 'Order',
      min: 0,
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
            description: 'Archive instead of deleting: archived sources disappear from the sources page.',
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
            description:
              'The source’s name without dates and versions: how the Wörter import recognises it. Empty for sources added in Vashabid.',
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
    beforeChange: [createEditedFlagHook(importedSources)],
    beforeOperation: [enforceEditorDrafts],
  },
  labels: { plural: 'Sources', singular: 'Source' },
  versions: contentVersions,
}
