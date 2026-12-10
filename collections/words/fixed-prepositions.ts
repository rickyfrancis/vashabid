import type { Field } from 'payload'

import {
  fixedPrepositionConfidences,
  type FixedPrepositionConfidence,
} from '../../src/lib/worter-import/word-relations'
import { caseField, measuredFiguresField, relationExampleField, textField } from './relation-fields'

const confidenceNames: Record<FixedPrepositionConfidence, string> = {
  'co-occurrence': 'Co-occurrence',
  dictionary: 'Dictionary',
  object: 'Measured as the object',
}

/**
 * The fixed prepositions of an adjective or noun (#25): stolz auf + Akk.
 * A verb's prepositions are the verb's own (#21), never imported twice.
 */
export const fixedPrepositionsField: Field = {
  name: 'fixedPrepositions',
  type: 'array',
  admin: {
    description:
      "The prepositions this adjective or noun takes (die Angst vor + Dat), in Wörter's order. A verb's prepositions are on its verb fields.",
    initCollapsed: true,
  },
  fields: [
    {
      type: 'row',
      fields: [
        textField('preposition', 'Preposition', { required: true, width: '33%' }),
        caseField('grammaticalCase', 'Case'),
        {
          name: 'confidence',
          type: 'select',
          admin: {
            description: 'From a dictionary, measured as the object, or found together in sentences.',
            width: '33%',
          },
          label: 'Confidence',
          options: fixedPrepositionConfidences.map((value) => ({ label: confidenceNames[value], value })),
          required: true,
        },
      ],
    },
    {
      type: 'row',
      fields: [
        textField('display', 'Display', { description: 'As learners see it: die Angst vor + Dat.', required: true, width: '50%' }),
        textField('english', 'English', { width: '50%' }),
      ],
    },
    relationExampleField,
    { name: 'note', type: 'textarea', label: 'Note' },
    measuredFiguresField([
      ['count', 'Sentences', 'Sentences with the word and the preposition.'],
      ['objectCount', 'As the object', 'Sentences in which the preposition’s phrase is the word’s object.'],
      ['share', 'Share', "Share of the word's sentences with the preposition, 0 to 1."],
      ['lift', 'Lift', 'How much more often the preposition goes with this word than with any word.'],
      ['caseShare', 'Case share', 'Share of those sentences with the case, 0 to 1.'],
    ]),
  ],
  label: 'Fixed prepositions',
}
