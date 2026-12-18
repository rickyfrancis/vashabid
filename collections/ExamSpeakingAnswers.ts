import type { CollectionConfig, Field } from 'payload'

import { conversationEndings } from '../src/features/exam-area/speaking/conversation/states'
import { submissionStates } from '../src/features/exam-area/writing/states'
import { canAccessAdminPanel, canReadGrammarProgress, nobody, nobodyField } from '../src/lib/payload/access'
import { learnerField } from './grammar-path-fields'

/** Only for the server's own work: in no answer of the API and in no download. */
const internal = (field: Field): Field => ({ ...field, access: { read: nobodyField }, admin: { hidden: true } }) as Field

/**
 * A learner's spoken answer to a task of *Sprechen* Teil 1 or 2 (#149), or their conversation of Teil 3 with the AI partner
 * (#155): one row each time they begin the task, with the grade. The recordings and transcripts of its steps are
 * `exam-recordings`; the turns of a conversation `exam-conversation-turns`. `draft` while the learner records and
 * corrects; then it waits for the grading runner, like a letter (`exam-submissions`). What is stored of a grade is what
 * the AI judged; the points follow from it (`src/features/exam-area/speaking/practice/grade.ts`).
 *
 * Written by the server only; a learner reads their own.
 */
export const ExamSpeakingAnswers: CollectionConfig = {
  slug: 'exam-speaking-answers',
  access: { admin: canAccessAdminPanel, create: nobody, delete: nobody, read: canReadGrammarProgress, update: nobody },
  admin: {
    defaultColumns: ['learner', 'task', 'round', 'state', 'updatedAt'],
    description: 'Spoken answers to speaking tasks, with their grades. Written by the server.',
    group: 'Learners',
  },
  fields: [
    learnerField,
    { name: 'task', type: 'relationship', label: 'Exam task', maxDepth: 0, relationTo: 'exam-tasks', required: true },
    {
      name: 'mock',
      type: 'relationship',
      admin: { description: 'The mock exam the answer was given in (#151); empty for practice.' },
      index: true,
      label: 'Mock exam',
      maxDepth: 0,
      relationTo: 'exam-attempts',
    },
    { name: 'round', type: 'number', admin: { description: 'How often the learner has begun this task.' }, min: 1, required: true },
    { name: 'state', type: 'select', index: true, options: [...submissionStates], required: true },
    { name: 'handedInAt', type: 'date' },
    { name: 'endedAt', type: 'date', admin: { description: 'When the conversation of Teil 3 ended.' } },
    { name: 'ending', type: 'select', admin: { description: 'Why the conversation of Teil 3 ended.' }, options: [...conversationEndings] },
    { name: 'verdict', type: 'json', admin: { description: 'The level of each criterion, with quotes, reasons and better sentences.' } },
    { name: 'failure', type: 'text', admin: { description: 'Why there is no grade.' } },
    { name: 'provider', type: 'text' },
    { name: 'model', type: 'text' },
    { name: 'gradingVersion', type: 'text', admin: { description: 'The version of the instructions for grading.' } },
    internal({ name: 'lease', type: 'text' }),
    internal({ name: 'claimedAt', type: 'date' }),
    internal({ name: 'leaseUntil', type: 'date' }),
  ],
  indexes: [{ fields: ['learner', 'task', 'round'], unique: true }],
}
