import type { GlobalConfig, TextFieldSingleValidation } from 'payload'

import {
  outsideLinkKindNames,
  outsideLinkKinds,
  urlPatternProblem,
} from '../src/features/outside-links/templates'
import { isAdminOrEditor } from '../src/lib/payload/access'

const validateUrlPattern: TextFieldSingleValidation = (value) => {
  if (value === null || value === undefined || value.trim() === '') return 'Enter a URL pattern.'
  return urlPatternProblem(value.trim()) ?? true
}

/**
 * The outside link templates (#28): links to dictionaries, corpora, video,
 * translation and pronunciation sites, filled per word on the word page. The
 * Wörter import fills the list from Wörter's link templates only while it is
 * empty; after that editors own it, so there are no re-import rules here.
 */
export const OutsideLinks: GlobalConfig = {
  slug: 'outside-links',
  access: {
    read: () => true,
    readVersions: isAdminOrEditor,
    update: isAdminOrEditor,
  },
  admin: {
    description:
      "The outside links every word page lists under \"Look further\", in this order, grouped by kind. In a URL pattern, {w} stands for the word's lemma (without the article); the DWDS dictionary link uses the word's own DWDS link where it has one. The Wörter import fills this list only while it is empty; after that it is yours, and later imports never change it.",
  },
  fields: [
    {
      name: 'templates',
      type: 'array',
      admin: { initCollapsed: true },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'name',
              type: 'text',
              admin: { description: 'The site, as learners see it.', width: '50%' },
              label: 'Name',
              required: true,
            },
            {
              name: 'kind',
              type: 'select',
              admin: { description: 'The group the link is listed in.', width: '50%' },
              label: 'Kind',
              options: outsideLinkKinds.map((kind) => ({ label: outsideLinkKindNames[kind], value: kind })),
              required: true,
            },
          ],
        },
        {
          name: 'urlPattern',
          type: 'text',
          admin: {
            description:
              'An https link with {w} once where the word goes, such as https://www.dwds.de/wb/{w}. The word is URL-encoded (schön → sch%C3%B6n).',
          },
          label: 'URL pattern',
          required: true,
          validate: validateUrlPattern,
        },
        {
          name: 'licenseNote',
          type: 'text',
          admin: { description: "The site's license, shown next to the link." },
          label: 'License note',
        },
        {
          name: 'note',
          type: 'textarea',
          admin: { description: 'What learners find there.' },
          label: 'Note',
        },
        {
          name: 'shown',
          type: 'checkbox',
          admin: { description: 'Untick to keep the template without listing it on word pages.' },
          defaultValue: true,
          label: 'Shown on word pages',
        },
      ],
      label: 'Outside link templates',
      labels: { plural: 'Templates', singular: 'Template' },
    },
  ],
  label: 'Outside links',
  versions: { drafts: false, max: 50 },
}
