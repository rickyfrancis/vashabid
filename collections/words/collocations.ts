import type { Field } from 'payload'

import {
  collocationFixedLists,
  collocationPatterns,
  type CollocationFixedList,
  type CollocationPattern,
} from '../../src/lib/worter-import/word-relations'
import {
  caseField,
  listWordField,
  measuredFiguresField,
  relationExampleField,
  textField,
  wordTypeField,
} from './relation-fields'

const patternNames: Record<CollocationPattern, string> = {
  'adjective-noun': 'Adjective + noun',
  'adjective-preposition': 'Adjective + preposition',
  'noun-preposition': 'Noun + preposition',
  'verb-adverb': 'Verb + adverb',
  'verb-object': 'Verb + object',
  'verb-prep-noun': 'Verb + preposition + noun',
  'verb-preposition': 'Verb + preposition',
}

const fixedListNames: Record<CollocationFixedList, string> = {
  'fixed-prepositions': 'Fixed prepositions',
  'verb-prepositions': "The verb's prepositions",
}

/** A word's collocations (#25): the words it goes with, in Wörter's order. */
export const collocationsField: Field = {
  name: 'collocations',
  type: 'array',
  admin: {
    description:
      "Words this word goes with, in Wörter's order: the pattern, the preposition and case, and an example with English. Weak ones are kept but not shown.",
    initCollapsed: true,
  },
  fields: [
    {
      type: 'row',
      fields: [
        textField('partner', 'Partner', { required: true, width: '33%' }),
        wordTypeField('partnerWordType', 'Partner part of speech'),
        {
          name: 'pattern',
          type: 'select',
          admin: { width: '33%' },
          label: 'Pattern',
          options: collocationPatterns.map((value) => ({ label: patternNames[value], value })),
          required: true,
        },
      ],
    },
    listWordField('partnerWord', 'partner'),
    {
      type: 'row',
      fields: [
        textField('preposition', 'Preposition', { width: '33%' }),
        caseField('grammaticalCase', 'Case'),
        textField('phrase', 'Phrase', { description: 'The collocation as a phrase (vor Angst zittern).', width: '33%' }),
      ],
    },
    relationExampleField,
    {
      type: 'row',
      fields: [
        {
          name: 'fixed',
          type: 'select',
          admin: {
            description: 'Also one of the fixed prepositions of this word (or of the verb).',
            width: '33%',
          },
          label: 'Fixed preposition',
          options: collocationFixedLists.map((value) => ({ label: fixedListNames[value], value })),
        },
        caseField('fixedCase', 'Fixed preposition case'),
        {
          name: 'weak',
          type: 'checkbox',
          admin: {
            description:
              "Weak: found in only a few sentences or with a low association score, below the bar for the word's shown collocations; Wörter lists weak ones after all the others, and about 1,000 words have only weak ones. Shown on the word page only for a word whose collocations are all weak: at most three with an association score of 20 or more, marked as less certain. Never used for review cards.",
            width: '33%',
          },
          defaultValue: false,
          label: 'Weak',
        },
      ],
    },
    measuredFiguresField([
      ['score', 'Score', 'How strongly the two words go together (association score).'],
      ['count', 'Sentences', 'Sentences the two words occur in together.'],
      ['caseShare', 'Case share', 'Share of those sentences with the case, 0 to 1.'],
      ['leipzigScore', 'Leipzig score', 'Association score in the Leipzig news corpus.'],
    ]),
  ],
  label: 'Collocations',
}
