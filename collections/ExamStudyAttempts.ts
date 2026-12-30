import type { CollectionConfig, Field } from 'payload'

import { studyAttemptStates } from '../src/features/exam-area/writing/states'
import { canAccessAdminPanel, canReadGrammarProgress, nobody, nobodyField } from '../src/lib/payload/access'
import { learnerField } from './grammar-path-fields'

/** Only for the server's own work: in no answer of the API and in no download. */
const internal = (field: Field): Field => ({ ...field, access: { read: nobodyField }, admin: { hidden: true } }) as Field

/**
 * The letters learners wrote in the Write mode of a study letter and had checked by AI (#264). The study letter is named
 * by its key in the exam bundle, so an attempt outlives a new import. Apart from the exam practice's letters
 * (`exam-submissions`): these count neither for readiness nor for the plan of the day.
 *
 * What is stored of a check is what the AI judged; the points follow from it (`src/features/exam-area/writing/grade.ts`).
 * An attempt that waits is taken by the grading runner. Written by the server only; a learner reads their own.
 */
export const ExamStudyAttempts: CollectionConfig = {
  slug: 'exam-study-attempts',
  access: { admin: canAccessAdminPanel, create: nobody, delete: nobody, read: canReadGrammarProgress, update: nobody },
  admin: {
    defaultColumns: ['learner', 'letterKey', 'state', 'createdAt'],
    description: 'Letters that learners wrote after a study letter and had checked by AI. Written by the server.',
    group: 'Learners',
  },
  fields: [
    learnerField,
    { name: 'letterKey', type: 'text', index: true, label: 'Study letter key', required: true },
    { name: 'state', type: 'select', index: true, options: [...studyAttemptStates], required: true },
    { name: 'text', type: 'textarea', required: true },
    { name: 'verdict', type: 'json', admin: { description: 'The level of each criterion, with quotes, reasons and corrections, what is good and what comes next.' } },
    // Texts, so that another provider or reason needs no migration.
    { name: 'failure', type: 'text', admin: { description: 'Why it was not checked.' } },
    { name: 'provider', type: 'text' },
    { name: 'model', type: 'text' },
    { name: 'gradingVersion', type: 'text', admin: { description: 'The version of the instructions for the check.' } },
    // The name the page gave the attempt: sent again after a lost answer, it is stored and paid for once.
    internal({ name: 'take', type: 'text', required: true }),
    internal({ name: 'lease', type: 'text' }),
    internal({ name: 'claimedAt', type: 'date' }),
    internal({ name: 'leaseUntil', type: 'date' }),
  ],
  indexes: [{ fields: ['learner', 'take'], unique: true }],
}
