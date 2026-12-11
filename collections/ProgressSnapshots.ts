import type { CollectionConfig, NumberField } from 'payload'

import {
  canAccessAdminPanel,
  canCreateGrammarProgress,
  canDeleteGrammarProgress,
  canReadGrammarProgress,
  canUpdateGrammarProgress,
} from '../src/lib/payload/access'
import { learnerField } from './grammar-path-fields'
import { forceLearnerOwner } from './hooks/grammar-path'

const figure = (name: string, label: string, description: string): NumberField => ({
  name,
  type: 'number',
  admin: { description, readOnly: true, width: '25%' },
  defaultValue: 0,
  label,
  min: 0,
  required: true,
})

/**
 * A learner's progress snapshot of one day (#40): the day's latest coverage
 * and vocabulary by learning stage, from which the progress view draws the
 * coverage history. One row per learner and day, written by the server the
 * first time a learner's state is loaded on a day and replaced by later loads
 * that day, never by a state read earlier (`capturedAt`); a day without
 * activity has no row. Owned like read marks: a
 * learner reads only their own and writes none through the API; deleted with
 * the learner (`removeLearnerData`).
 */
export const ProgressSnapshots: CollectionConfig = {
  slug: 'progress-snapshots',
  access: {
    admin: canAccessAdminPanel,
    create: canCreateGrammarProgress,
    delete: canDeleteGrammarProgress,
    read: canReadGrammarProgress,
    update: canUpdateGrammarProgress,
  },
  admin: {
    defaultColumns: ['learner', 'day', 'coverageSeenSpoken', 'coverageLearntSpoken', 'wordsLearnt'],
    description: "Each learner's daily coverage and vocabulary, for the coverage history. Written by the server.",
    group: 'Learners',
  },
  fields: [
    learnerField,
    {
      name: 'day',
      type: 'date',
      admin: {
        date: { pickerAppearance: 'dayOnly' },
        description: 'The UTC day, stored at midnight UTC.',
        readOnly: true,
      },
      index: true,
      label: 'Day',
      required: true,
    },
    {
      name: 'capturedAt',
      type: 'date',
      admin: {
        date: { pickerAppearance: 'dayAndTime' },
        description:
          "When the learner's state this snapshot was taken from was read. A snapshot captured earlier never replaces it.",
        readOnly: true,
      },
      label: 'Captured at',
      required: true,
    },
    {
      type: 'row',
      fields: [
        figure('coverageSeenSpoken', 'Coverage seen, spoken (%)', 'Film and TV German: every vocabulary word.'),
        figure('coverageSeenWritten', 'Coverage seen, written (%)', 'The news: every vocabulary word.'),
        figure('coverageLearntSpoken', 'Coverage learnt, spoken (%)', 'Film and TV German: learnt words.'),
        figure('coverageLearntWritten', 'Coverage learnt, written (%)', 'The news: learnt words.'),
      ],
    },
    {
      type: 'row',
      fields: [
        figure('wordsLearning', 'Words learning', 'Vocabulary words still being learnt.'),
        figure('wordsLearnt', 'Words learnt', 'Learnt in review (every card solidly remembered).'),
        figure('wordsKnown', 'Known words', 'Marked known.'),
      ],
    },
  ],
  hooks: {
    beforeValidate: [forceLearnerOwner],
  },
  indexes: [{ fields: ['learner', 'day'], unique: true }],
}
