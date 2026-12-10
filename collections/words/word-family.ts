import type { Field } from 'payload'

import { familyRelations, type FamilyRelation } from '../../src/lib/worter-import/word-relations'
import { listWordField, textField, wordTypeField } from './relation-fields'

const relationNames: Record<FamilyRelation, string> = {
  base: 'Base',
  'base-of-base': 'Base of the base',
  derived: 'Derived',
  'derived-of-derived': 'Derived from a derived word',
  related: 'Related',
  sibling: 'Sibling',
}

/** The members of a word's family Wörter shows (#25): Angst → ängstlich. */
export const wordFamilyField: Field = {
  name: 'wordFamily',
  type: 'array',
  admin: {
    description: "The word's family members Wörter shows, in its order: how each is related, and through which word.",
    initCollapsed: true,
  },
  fields: [
    {
      type: 'row',
      fields: [
        textField('lemma', 'Member', { required: true, width: '33%' }),
        wordTypeField('wordType', 'Part of speech'),
        {
          name: 'relation',
          type: 'select',
          admin: { width: '33%' },
          label: 'Relation',
          options: familyRelations.map((value) => ({ label: relationNames[value], value })),
          required: true,
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'distance',
          type: 'number',
          admin: { description: 'Steps from the word: 1, or 2 through another member.', width: '33%' },
          label: 'Distance',
          min: 1,
        },
        textField('via', 'Via', { description: 'The member in between, two steps away.', width: '67%' }),
      ],
    },
    listWordField('memberWord', 'member'),
  ],
  label: 'Word family',
}
