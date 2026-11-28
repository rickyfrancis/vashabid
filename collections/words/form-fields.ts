import type { Field } from 'payload'

import {
  grammaticalCaseNames,
  grammaticalCases,
  grammaticalNumberNames,
  grammaticalNumbers,
  nounArticles,
} from '../../src/features/words/forms'

const isWordType =
  (...wordTypes: string[]) =>
  (data: Partial<Record<string, unknown>>): boolean =>
    wordTypes.includes(String(data.wordType))

const caseField: Field = {
  name: 'grammaticalCase',
  type: 'select',
  admin: { width: '25%' },
  label: 'Case',
  options: grammaticalCases.map((value) => ({ label: grammaticalCaseNames[value], value })),
  required: true,
}

const formField: Field = {
  name: 'form',
  type: 'text',
  admin: { width: '50%' },
  // Search by any form (#29) matches this column.
  index: true,
  label: 'Form',
  required: true,
}

/**
 * How a noun changes (from Wörter's `words`, `noun_cases` and
 * `noun_patterns`). The plural itself stays in `pluralForm`; the gender in
 * `gender`.
 */
export const nounFormFields: Field = {
  name: 'noun',
  type: 'group',
  admin: {
    condition: isWordType('noun'),
    description: 'Articles, the four cases in both numbers, and the gender rule the ending follows.',
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'article',
          type: 'select',
          admin: {
            description: 'A plural-only noun (die Leute) has an article but no gender.',
            width: '33%',
          },
          label: 'Article',
          options: [...nounArticles],
        },
        {
          name: 'allArticles',
          type: 'select',
          admin: { description: 'Every article this spelling takes (der / das Band).', width: '33%' },
          hasMany: true,
          label: 'All articles',
          options: [...nounArticles],
        },
        {
          name: 'genitive',
          type: 'text',
          admin: { description: 'The genitive singular without article (Mannes).', width: '33%' },
          label: 'Genitive',
        },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'pluralOnly', type: 'checkbox', admin: { width: '50%' }, label: 'Plural only' },
        { name: 'singularOnly', type: 'checkbox', admin: { width: '50%' }, label: 'Singular only' },
      ],
    },
    {
      name: 'cases',
      type: 'array',
      admin: { description: 'The case forms with their article.', initCollapsed: true },
      fields: [
        {
          type: 'row',
          fields: [
            caseField,
            {
              name: 'number',
              type: 'select',
              admin: { width: '25%' },
              label: 'Number',
              options: grammaticalNumbers.map((value) => ({
                label: grammaticalNumberNames[value],
                value,
              })),
              required: true,
            },
            formField,
          ],
        },
      ],
      label: 'Case forms',
    },
    {
      type: 'row',
      fields: [
        {
          name: 'genderRule',
          type: 'relationship',
          admin: { description: 'The ending rule that predicts this noun’s gender.', width: '50%' },
          label: 'Gender rule',
          maxDepth: 0,
          relationTo: 'gender-rules',
        },
        {
          name: 'genderException',
          type: 'checkbox',
          admin: {
            description: 'The noun has the rule’s ending but another gender.',
            width: '50%',
          },
          label: 'Exception to the gender rule',
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'pluralPattern',
          type: 'text',
          admin: { description: 'How the plural is formed (-(e)n, -¨er, -s, adjectival…).', width: '50%' },
          label: 'Plural pattern',
        },
        {
          name: 'pluralIssue',
          type: 'text',
          admin: { description: 'Anything unusual about the plural (no plural, plural only…).', width: '50%' },
          label: 'Plural issue',
        },
      ],
    },
  ],
  label: 'Noun forms',
}
