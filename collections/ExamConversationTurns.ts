import type { CollectionConfig, Field } from 'payload'

import { turnSpeakers, turnStates } from '../src/features/exam-area/speaking/conversation/states'
import { canAccessAdminPanel, canReadGrammarProgress, nobody, nobodyField } from '../src/lib/payload/access'
import { learnerField } from './grammar-path-fields'

/** Only for the server's own work: in no answer of the API and in no download. */
const internal = (field: Field): Field => ({ ...field, access: { read: nobodyField }, admin: { hidden: true } }) as Field

/**
 * One turn of a conversation of *Sprechen* Teil 3 with the AI partner (#155): what the learner typed or said and
 * confirmed, or what the partner answered. The conversation itself is a spoken answer (`exam-speaking-answers`), graded
 * like the others. The partner's turn is asked for in the background (`speaking/conversation/partner.ts`), once.
 *
 * Written by the server only; a learner reads their own.
 */
export const ExamConversationTurns: CollectionConfig = {
  slug: 'exam-conversation-turns',
  access: { admin: canAccessAdminPanel, create: nobody, delete: nobody, read: canReadGrammarProgress, update: nobody },
  admin: {
    defaultColumns: ['learner', 'answer', 'index', 'speaker', 'state', 'createdAt'],
    description: 'Turns of conversations with the AI partner. Written by the server.',
    group: 'Learners',
  },
  fields: [
    learnerField,
    { name: 'answer', type: 'relationship', label: 'Conversation', maxDepth: 0, relationTo: 'exam-speaking-answers', required: true },
    { name: 'index', type: 'number', admin: { description: 'The turn of the conversation, from 0.' }, min: 0, required: true },
    { name: 'speaker', type: 'select', options: [...turnSpeakers], required: true },
    { name: 'state', type: 'select', index: true, options: [...turnStates], required: true },
    { name: 'text', type: 'textarea', admin: { description: 'Empty while the partner’s turn is on its way.' } },
    { name: 'failure', type: 'text', admin: { description: 'Why the partner’s turn has no text.' } },
    { name: 'spoken', type: 'checkbox', admin: { description: 'The learner said it, and the text is the confirmed transcript.' }, defaultValue: false },
    { name: 'askedAgain', type: 'number', admin: { description: 'How often the learner asked again for the partner’s turn that failed.' }, defaultValue: 0, min: 0 },
    internal({ name: 'take', type: 'text' }),
    internal({ name: 'lease', type: 'text' }),
    internal({ name: 'claimedAt', type: 'date' }),
    internal({ name: 'leaseUntil', type: 'date' }),
  ],
  indexes: [{ fields: ['answer', 'index'], unique: true }],
}
