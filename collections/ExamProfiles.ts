import type { CollectionConfig, Field } from 'payload'

import { federalStateKeys, federalStates } from '../src/features/exam/lid'

import { sheetLooks } from '../src/features/exam-area/sheets/looks'
import { MAX_MINUTES_PER_DAY, MIN_MINUTES_PER_DAY } from '../src/features/exam-area/minutes'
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
 * How one account prepares for the exam (#136): when it is, how long they have a day, whether new words come from the
 * exam word list (#145), the date and federal state of the test "Leben in Deutschland" (#152), what goes on the head of
 * the answer sheet (#256), and today's plan. Only the plan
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
    description: 'How a learner granted the exam prepares for the exam. Written by the server.',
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
      name: 'examPath',
      type: 'checkbox',
      admin: { description: 'New words come from the exam word list, most frequent first, instead of the batch path.' },
      defaultValue: false,
      label: 'Learn new words from the exam word list',
    },
    {
      type: 'row',
      fields: [
        {
          name: 'lidDate',
          type: 'date',
          admin: { date: { pickerAppearance: 'dayOnly' }, description: 'The day of the test "Leben in Deutschland", stored at midnight UTC.', width: '50%' },
          label: 'Leben in Deutschland: test date',
        },
        {
          name: 'lidState',
          type: 'select',
          admin: { description: 'Only its questions are asked besides the general ones.', width: '50%' },
          label: 'Leben in Deutschland: federal state',
          options: federalStateKeys.map((value) => ({ label: federalStates[value], value })),
        },
      ],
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
      name: 'shown',
      type: 'json',
      admin: { description: 'What that plan has shown, in the order in which it came. It is not pushed out by what comes later.' },
      label: 'Shown',
    },
    {
      name: 'shortDay',
      type: 'checkbox',
      admin: { description: 'That day has only half the minutes.' },
      defaultValue: false,
      label: 'Short day',
    },
    {
      type: 'row',
      fields: [
        {
          name: 'weeklyEmail',
          type: 'checkbox',
          // The learner's choice alone: an admin sees it, and cannot switch it on for them.
          admin: { description: 'A summary of the week by email (#161). Off until the learner switches it on.', readOnly: true, width: '50%' },
          defaultValue: false,
          label: 'Weekly email',
        },
        {
          name: 'weeklyEmailWeek',
          type: 'text',
          admin: { description: 'The last week (ISO, such as 2026-W51) a weekly email was sent for: never two in one week.', readOnly: true, width: '50%' },
          label: 'Weekly email sent for',
        },
      ],
    },
    {
      name: 'practised',
      type: 'json',
      admin: { description: 'The minutes of the entries ticked off on each of the last 14 days, for the weekly email (#161).' },
      label: 'Minutes practised',
    },
    {
      name: 'mockSkipped',
      type: 'date',
      admin: { date: { pickerAppearance: 'dayOnly' }, description: 'The day the learner last skipped a suggested mock exam (#161).' },
      label: 'Mock exam skipped on',
    },
    {
      name: 'dayPhrases',
      type: 'json',
      admin: { description: 'The exam phrases the learner chose to read before the exam (#161), by id; empty until they choose.' },
      label: 'Phrases for the exam day',
    },
    {
      type: 'collapsible',
      label: 'Answer sheet',
      admin: { initCollapsed: true },
      fields: [
        { name: 'sheetName', type: 'text', label: 'Surname on the answer sheet', maxLength: 60 },
        { name: 'sheetFirstName', type: 'text', label: 'First name on the answer sheet', maxLength: 60 },
        { name: 'sheetBirthDate', type: 'date', admin: { date: { pickerAppearance: 'dayOnly' }, description: 'Stored at midnight UTC.' }, label: 'Birth date' },
        { name: 'sheetCentre', type: 'text', label: 'Test centre', maxLength: 100 },
        { name: 'sheetTown', type: 'text', admin: { description: 'The last one used, suggested for the next sheet.' }, label: 'Town', maxLength: 100 },
        { name: 'sheetLook', type: 'select', label: 'Look of the answer sheet', options: [...sheetLooks] },
      ],
    },
    { name: 'ticked', type: 'json', admin: { description: 'What was ticked off that day; false where the tick was taken back.' }, label: 'Ticked off' },
  ],
  hooks: {
    beforeValidate: [forceLearnerOwner],
  },
}
