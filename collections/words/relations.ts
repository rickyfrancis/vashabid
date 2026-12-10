import type { Tab } from 'payload'

import { collocationsField } from './collocations'
import { compoundsField } from './compounds'
import { fixedPrepositionsField } from './fixed-prepositions'
import { wordFamilyField } from './word-family'
import { wordPartsField } from './word-parts'

/** The admin tab with a word's relations (#25), imported by `collections/Words.ts`. */
export const wordRelationsTab: Tab = {
  label: 'Word relations',
  admin: {
    description:
      'Which words belong together: fixed prepositions, collocations, the word family, compounds and how the word is built. Imported from Wörter.',
  },
  fields: [fixedPrepositionsField, collocationsField, wordFamilyField, compoundsField, wordPartsField],
}
