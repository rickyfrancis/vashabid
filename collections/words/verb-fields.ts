import type { Field, FieldAccess } from 'payload'

import { grammaticalCaseNames, grammaticalCases } from '../../src/features/words/forms'
import {
  verbAuxiliaries,
  verbPersonNames,
  verbPersons,
  verbReflexiveNames,
  verbReflexives,
  verbReflexiveUseNames,
  verbReflexiveUses,
  verbTenseNames,
  verbTenses,
  verbTransitivities,
  verbTransitivityNames,
  verbTypeNames,
  verbTypes,
} from '../../src/features/words/verb-forms'

/** Measured figures: written only by the Wörter import (`overrideAccess`). */
const writtenByWorterImport: FieldAccess = () => false

const caseOptions = grammaticalCases.map((value) => ({ label: grammaticalCaseNames[value], value }))

const text = (
  name: string,
  label: string,
  { description, required = false, width = '33%' }: { description?: string; required?: boolean; width?: string } = {},
): Field => ({
  name,
  type: 'text',
  admin: { description, width },
  label,
  required,
})

/**
 * How a verb changes and builds sentences (Wörter's `words` verb columns and
 * `conjugations`). Editable, except the measured figures (object cases as
 * measured, reflexive share).
 */
export const verbFormFields: Field = {
  name: 'verb',
  type: 'group',
  admin: {
    condition: (data) => data.wordType === 'verb',
    description: 'Principal parts, auxiliary, the full conjugation, valency and reflexive use.',
  },
  fields: [
    {
      type: 'row',
      fields: [
        text('present3sg', 'Present (er/sie/es)', { description: 'geht, fängt an' }),
        text('praeteritum', 'Präteritum', { description: 'ging' }),
        text('partizip2', 'Partizip II', { description: 'gegangen' }),
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'auxiliaries',
          type: 'select',
          admin: {
            description: 'The perfect’s auxiliary; both when it depends, the usual one first.',
            width: '33%',
          },
          hasMany: true,
          label: 'Auxiliary',
          options: verbAuxiliaries.map((value) => ({ label: value, value })),
        },
        {
          name: 'auxiliaryNote',
          type: 'textarea',
          admin: { description: 'When each auxiliary is used.', width: '67%' },
          label: 'Auxiliary note',
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'verbType',
          type: 'select',
          admin: { width: '33%' },
          label: 'Verb type',
          options: verbTypes.map((value) => ({ label: verbTypeNames[value], value })),
        },
        text('ablaut', 'Ablaut', { description: 'The vowel series of a strong verb (e – i – a).' }),
        {
          name: 'strongClass',
          type: 'number',
          admin: { description: 'The strong-verb class.', width: '33%' },
          label: 'Strong class',
          max: 7,
          min: 1,
        },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'irregular', type: 'checkbox', admin: { width: '33%' }, label: 'Irregular' },
        text('presentChange', 'Present change', {
          description: 'The stem change of du and er (du fährst, er fährt).',
        }),
        {
          name: 'separable',
          type: 'checkbox',
          admin: { width: '16%' },
          label: 'Separable',
        },
        text('separablePrefix', 'Separable prefix', { description: 'an (fängt an)', width: '17%' }),
      ],
    },
    {
      name: 'conjugation',
      type: 'array',
      admin: {
        description: 'Every tense and mood × person; alternatives stay in one cell (geh! / gehe!).',
        initCollapsed: true,
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'tense',
              type: 'select',
              admin: { width: '30%' },
              label: 'Tense or mood',
              options: verbTenses.map((value) => ({ label: verbTenseNames[value], value })),
              required: true,
            },
            {
              name: 'person',
              type: 'select',
              admin: { width: '20%' },
              label: 'Person',
              options: verbPersons.map((value) => ({ label: verbPersonNames[value], value })),
              required: true,
            },
            {
              name: 'form',
              type: 'text',
              admin: { width: '50%' },
              // Search by any form (#29) matches this column.
              index: true,
              label: 'Form',
              required: true,
            },
          ],
        },
      ],
      label: 'Conjugation',
    },
    {
      type: 'row',
      fields: [
        {
          name: 'objectCases',
          type: 'select',
          access: { create: writtenByWorterImport, update: writtenByWorterImport },
          admin: {
            description: 'Measured by Wörter: the object cases the verb takes. Read-only.',
            readOnly: true,
            width: '50%',
          },
          hasMany: true,
          label: 'Object cases (measured)',
          options: caseOptions,
        },
        {
          name: 'transitivity',
          type: 'select',
          admin: { width: '50%' },
          label: 'Transitivity',
          options: verbTransitivities.map((value) => ({ label: verbTransitivityNames[value], value })),
        },
      ],
    },
    {
      name: 'meaningPatterns',
      type: 'array',
      admin: { description: 'Valency: the sentence patterns and what the verb means in each.' },
      fields: [
        {
          type: 'row',
          fields: [
            text('pattern', 'Pattern', { required: true, width: '50%' }),
            text('englishMeaning', 'English meaning', { width: '50%' }),
          ],
        },
      ],
      label: 'Meaning patterns',
    },
    {
      name: 'prepositions',
      type: 'array',
      admin: { description: 'The prepositions the verb takes, with their case.' },
      fields: [
        {
          type: 'row',
          fields: [
            text('preposition', 'Preposition', { required: true, width: '50%' }),
            {
              name: 'grammaticalCase',
              type: 'select',
              admin: { width: '50%' },
              label: 'Case',
              options: caseOptions,
            },
          ],
        },
      ],
      label: 'Prepositions',
    },
    {
      type: 'row',
      fields: [
        {
          name: 'reflexive',
          type: 'select',
          admin: { description: 'The reflexive pronoun’s case.', width: '33%' },
          label: 'Reflexive',
          options: verbReflexives.map((value) => ({ label: verbReflexiveNames[value], value })),
        },
        {
          name: 'reflexiveUse',
          type: 'select',
          admin: { width: '33%' },
          label: 'Reflexive use',
          options: verbReflexiveUses.map((value) => ({ label: verbReflexiveUseNames[value], value })),
        },
        {
          name: 'reflexiveShare',
          type: 'number',
          access: { create: writtenByWorterImport, update: writtenByWorterImport },
          admin: {
            description: 'Measured by Wörter: the share of reflexive uses (0–1). Read-only.',
            readOnly: true,
            width: '33%',
          },
          label: 'Reflexive share (measured)',
          max: 1,
          min: 0,
        },
      ],
    },
  ],
  label: 'Verb forms',
}
