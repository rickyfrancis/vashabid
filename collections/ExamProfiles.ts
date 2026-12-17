import type { CollectionConfig, Field } from 'payload'

import { MAX_MINUTES_PER_DAY, MIN_MINUTES_PER_DAY } from '../src/features/exam-pages/minutes'
import {
  canAccessAdminPanel,
  canCreateGrammarProgress,
  canDeleteGrammarProgress,
  canReadGrammarProgress,
  canUpdateGrammarProgress,
} from '../src/lib/payload/access'
import { learnerField } from './grammar-path-fields'
import { forceLearnerOwner } from './hooks/grammar-path'

/**
 * How one account prepares for the exam (#136): when it is, how long they have a day, and today's plan. Only the plan
 * of the last day they looked is here, so a missed day leaves nothing behind. Owned like read marks: a learner reads
 * their own and writes it through the server, never the API.
 */
export const ExamProfiles: CollectionConfig = {
  slug: 'exam-profiles',
  access: {
    admin: canAccessAdminPanel,
    create: canCreateGrammarProgress,
    delete: canDeleteGrammarProgress,
    read: canReadGrammarProgress,
    update: canUpdateGrammarProgress,
  },
  admin: {
    defaultColumns: ['learner', 'updatedAt'],
    description: 'How a learner with the exam feature prepares for the exam. Written by the server.',
    group: 'Learners',
  },
  fields: [
    { ...learnerField, unique: true } as Field,
    {
      name: 'examDate',
      type: 'date',
      admin: { date: { pickerAppearance: 'dayOnly' }, description: 'The day of the exam, stored at midnight UTC.' },
      label: 'Exam date',
    },
    {
      name: 'minutesPerDay',
      type: 'number',
      admin: { description: 'Empty: the usual number.' },
      label: 'Minutes a day',
      max: MAX_MINUTES_PER_DAY,
      min: MIN_MINUTES_PER_DAY,
    },
    {
      name: 'focus',
      type: 'checkbox',
      admin: { description: 'Signing in leads to the exam pages.' },
      defaultValue: true,
      label: 'Start with the exam pages',
    },
    {
      name: 'plannedDay',
      type: 'date',
      admin: { date: { pickerAppearance: 'dayOnly' }, description: 'The day the plan below is for, stored at midnight UTC.' },
      label: 'Planned day',
    },
    {
      name: 'plannedFrom',
      type: 'json',
      admin: { description: 'What there was to do when that day began. The plan follows from it.' },
      label: 'Planned from',
    },
    {
      name: 'shortDay',
      type: 'checkbox',
      admin: { description: 'That day has only half the minutes.' },
      defaultValue: false,
      label: 'Short day',
    },
    { name: 'ticked', type: 'json', admin: { description: 'What was ticked off that day.' }, label: 'Ticked off' },
  ],
  hooks: {
    beforeValidate: [forceLearnerOwner],
  },
}
