import type { CollectionConfig, Field } from 'payload'

import { submissionModes, submissionStates } from '../src/features/exam-area/writing/states'
import { ratingsEndpoint } from './endpoints/ratings'
import { canAccessAdminPanel, canReadGrammarProgress, nobody, nobodyField } from '../src/lib/payload/access'
import { learnerField } from './grammar-path-fields'

/** Only for the server's own work: in no answer of the API and in no download. */
const internal = (field: Field): Field => ({ ...field, access: { read: nobodyField }, admin: { hidden: true } }) as Field

/**
 * The letters a learner writes for the exam (#140): a first version, and a second one after its grade. `round` counts how
 * often they began the same task anew. What is stored of a grade is what the AI judged; the points follow from it
 * (`src/features/exam-area/writing/grade.ts`).
 *
 * A letter that waits for its grade is taken by the grading runner (`writing/runner.ts`), which holds it with a lease.
 * Written by the server only; a learner reads their own.
 */
export const ExamSubmissions: CollectionConfig = {
  slug: 'exam-submissions',
  access: { admin: canAccessAdminPanel, create: nobody, delete: nobody, read: canReadGrammarProgress, update: nobody },
  admin: {
    defaultColumns: ['learner', 'task', 'version', 'state', 'updatedAt'],
    description:
      "Letters that learners wrote for the exam, with their grades. Written by the server. For calibration, /api/exam-submissions/ratings.csv has the letters a person gave points beside the AI's grade: no learner field, but the letter text may contain names.",
    group: 'Learners',
  },
  endpoints: [ratingsEndpoint],
  fields: [
    learnerField,
    { name: 'task', type: 'relationship', label: 'Exam task', maxDepth: 0, relationTo: 'exam-tasks' },
    {
      name: 'mock',
      type: 'relationship',
      admin: { description: 'The mock exam the letter was written in (#151); empty for practice.' },
      index: true,
      label: 'Mock exam',
      maxDepth: 0,
      relationTo: 'exam-attempts',
    },
    {
      name: 'sheet',
      type: 'relationship',
      admin: { description: 'The answer sheet of a test from outside (#256) the letter was written for; empty otherwise.' },
      index: true,
      label: 'Answer sheet',
      maxDepth: 0,
      relationTo: 'exam-attempts',
    },
    { name: 'sheetTask', type: 'json', admin: { description: 'A copy of the letter task of the test from outside, which has no exam task.' }, label: 'Task of the sheet' },
    { name: 'round', type: 'number', admin: { description: 'How often the learner has begun this task.' }, min: 1, required: true },
    { name: 'version', type: 'number', max: 2, min: 1, required: true },
    { name: 'mode', type: 'select', options: [...submissionModes], required: true },
    { name: 'state', type: 'select', index: true, options: [...submissionStates], required: true },
    { name: 'plan', type: 'json' },
    { name: 'text', type: 'textarea' },
    { name: 'handedInAt', type: 'date' },
    { name: 'verdict', type: 'json', admin: { description: 'The level of each criterion, with quotes, reasons and corrections.' } },
    {
      name: 'correctionTopics',
      type: 'json',
      admin: { description: "The grammar topic of each correction, in the grade's order: a topic's id or null (#147). Empty until the AI was asked." },
    },
    {
      name: 'personPoints',
      type: 'json',
      admin: { description: "A person's points for the letter (#157): 0 to 5 for each criterion, with notes and the rater's role, never their name." },
    },
    // Texts, so that another provider or reason needs no migration.
    { name: 'failure', type: 'text', admin: { description: 'Why there is no grade.' } },
    { name: 'provider', type: 'text' },
    { name: 'model', type: 'text' },
    { name: 'gradingVersion', type: 'text', admin: { description: 'The version of the instructions for grading.' } },
    internal({ name: 'revision', type: 'text' }),
    internal({ name: 'lease', type: 'text' }),
    internal({ name: 'claimedAt', type: 'date' }),
    internal({ name: 'leaseUntil', type: 'date' }),
  ],
  indexes: [{ fields: ['learner', 'task', 'round', 'version'], unique: true }],
}
