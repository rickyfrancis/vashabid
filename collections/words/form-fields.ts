import type { Field } from 'payload'

import {
  adjectiveDeclensionNames,
  adjectiveDeclensions,
  declensionGenderNames,
  declensionGenders,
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

/** Comparison and declension (Wörter's `words` and `adjective_declension`). */
export const adjectiveFormFields: Field = {
  name: 'adjective',
  type: 'group',
  admin: {
    condition: isWordType('adjective', 'adverb'),
    description: 'Comparison and the full declension: strong, weak and mixed × case × gender.',
  },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'comparative', type: 'text', admin: { width: '50%' }, label: 'Comparative' },
        {
          name: 'superlative',
          type: 'text',
          admin: { description: 'With am (am besten).', width: '50%' },
          label: 'Superlative',
        },
      ],
    },
    {
      name: 'declension',
      type: 'array',
      admin: {
        description: 'Weak and mixed forms carry the article they follow (der gute, ein guter).',
        initCollapsed: true,
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'declension',
              type: 'select',
              admin: { width: '20%' },
              label: 'Declension',
              options: adjectiveDeclensions.map((value) => ({
                label: adjectiveDeclensionNames[value],
                value,
              })),
              required: true,
            },
            { ...caseField, admin: { width: '20%' } },
            {
              name: 'gender',
              type: 'select',
              admin: { width: '20%' },
              label: 'Gender',
              options: declensionGenders.map((value) => ({
                label: declensionGenderNames[value],
                value,
              })),
              required: true,
            },
            { ...formField, admin: { width: '40%' } },
          ],
        },
      ],
      label: 'Declension',
    },
  ],
  label: 'Adjective forms',
}

/** The case a preposition governs; what a contraction contracts (im = in dem). */
export const prepositionFormFields: Field = {
  name: 'preposition',
  type: 'group',
  admin: {
    condition: isWordType('preposition', 'preposition-contraction'),
    description: 'The case the preposition governs and, for a contraction, what it contracts.',
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'governedCases',
          type: 'select',
          admin: { description: 'Two for a two-way preposition (Akkusativ / Dativ).', width: '50%' },
          hasMany: true,
          label: 'Governed case',
          options: grammaticalCases.map((value) => ({ label: grammaticalCaseNames[value], value })),
        },
        {
          name: 'contractionOf',
          type: 'text',
          admin: { description: 'The preposition and article it contracts (in dem).', width: '50%' },
          label: 'Contraction of',
        },
      ],
    },
    {
      name: 'caseNote',
      type: 'textarea',
      admin: { description: 'When the case changes (wohin? Akkusativ, wo? Dativ).' },
      label: 'Case note',
    },
  ],
  label: 'Preposition forms',
}
