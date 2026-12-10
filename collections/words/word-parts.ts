import type { Field } from 'payload'

import { wordPartKinds, wordPartRoles } from '../../src/lib/worter-import/word-relations'
import { listWordField, textField, wordTypeField } from './relation-fields'

const capitalised = (value: string) => value[0].toUpperCase() + value.slice(1)

/** How a word is built (#25): Abfahrt = ab + Fahrt. */
export const wordPartsField: Field = {
  name: 'wordParts',
  type: 'array',
  admin: {
    description: 'How this word is built, part by part: a compound, a derivation with prefixes and suffixes, or a conversion.',
    initCollapsed: true,
  },
  fields: [
    {
      type: 'row',
      fields: [
        textField('form', 'Form', { description: 'As written in the word.', width: '25%' }),
        textField('lemma', 'Lemma', { width: '25%' }),
        wordTypeField('wordType', 'Part of speech', false),
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'kind',
          type: 'select',
          admin: { width: '50%' },
          label: 'How the word is built',
          options: wordPartKinds.map((value) => ({ label: capitalised(value), value })),
          required: true,
        },
        {
          name: 'role',
          type: 'select',
          admin: { width: '50%' },
          label: 'Role',
          options: wordPartRoles.map((value) => ({ label: value === 'linking' ? 'Linking element' : capitalised(value), value })),
          required: true,
        },
      ],
    },
    listWordField('partWord', 'part'),
  ],
  label: 'Parts',
}
