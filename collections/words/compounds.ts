import type { Field } from 'payload'

import { compoundPositions } from '../../src/lib/worter-import/word-relations'
import { listWordField, textField, wordTypeField } from './relation-fields'

/** The common compounds that contain a word (#25): Angst → Angsthase; the most frequent rare ones where it has no common one (#237). */
export const compoundsField: Field = {
  name: 'compounds',
  type: 'array',
  admin: {
    description: "Common compounds that contain this word, in Wörter's order; for a word without any, its few most frequent ones.",
    initCollapsed: true,
  },
  fields: [
    {
      type: 'row',
      fields: [
        textField('lemma', 'Compound', { required: true, width: '33%' }),
        wordTypeField('wordType', 'Part of speech'),
        {
          name: 'position',
          type: 'select',
          admin: { description: 'Where this word stands in the compound.', width: '17%' },
          label: 'Position',
          options: compoundPositions.map((value) => ({ label: value[0].toUpperCase() + value.slice(1), value })),
        },
        textField('linking', 'Linking element', { description: 'Todesangst: es.', width: '17%' }),
      ],
    },
    listWordField('compoundWord', 'compound'),
  ],
  label: 'Compounds',
}
