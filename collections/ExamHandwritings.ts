import type { CollectionConfig, Field } from 'payload'

import { submissionStates } from '../src/features/exam-area/writing/states'
import { canAccessAdminPanel, canReadGrammarProgress, nobody, nobodyField } from '../src/lib/payload/access'
import { learnerField } from './grammar-path-fields'

/** Only for the server's own work: in no answer of the API and in no download. */
const internal = (field: Field): Field => ({ ...field, access: { read: nobodyField }, admin: { hidden: true } }) as Field

/**
 * A letter written by hand (#157): its photos (`exam-letter-photos`) and what the AI read in them. `draft`: the learner
 * takes the photos; `waiting` and `running`: they are being read, by the grading runner with a desk of its own
 * (`writing/handwriting/reader.ts`), which holds it with a lease; `done` or `failed`. What was read goes into the letter
 * only while that is empty; the learner corrects it there, and handing the letter in confirms it.
 *
 * Written by the server only; a learner reads their own.
 */
export const ExamHandwritings: CollectionConfig = {
  slug: 'exam-handwritings',
  access: { admin: canAccessAdminPanel, create: nobody, delete: nobody, read: canReadGrammarProgress, update: nobody },
  admin: {
    defaultColumns: ['learner', 'letter', 'state', 'updatedAt'],
    description: 'Letters written by hand, and what the AI read in their photos. Written by the server.',
    group: 'Learners',
  },
  fields: [
    learnerField,
    { name: 'letter', type: 'relationship', maxDepth: 0, relationTo: 'exam-submissions', required: true, unique: true },
    { name: 'task', type: 'relationship', label: 'Exam task', maxDepth: 0, relationTo: 'exam-tasks', required: true },
    { name: 'state', type: 'select', index: true, options: [...submissionStates], required: true },
    { name: 'verdict', type: 'json', admin: { description: 'What the AI read: the text as written, with [?] for what it could not read.' } },
    { name: 'filledIn', type: 'checkbox', admin: { description: 'What was read went into the letter, which was empty.' }, defaultValue: false },
    {
      name: 'typesItself',
      type: 'checkbox',
      admin: { description: 'The learner chose to type the letter from their pages.' },
      defaultValue: false,
    },
    { name: 'failure', type: 'text', admin: { description: 'Why nothing was read.' } },
    { name: 'photosGoneAt', type: 'date', admin: { description: 'When the photos were deleted: the letter was handed in, or they were 7 days old.' } },
    { name: 'provider', type: 'text' },
    { name: 'model', type: 'text' },
    { name: 'gradingVersion', type: 'text', admin: { description: 'The version of the instructions for reading.' }, label: 'Reading version' },
    internal({ name: 'lease', type: 'text' }),
    internal({ name: 'claimedAt', type: 'date' }),
    internal({ name: 'leaseUntil', type: 'date' }),
  ],
}
