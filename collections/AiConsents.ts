import type { CollectionConfig } from 'payload'

import { canAccessAdminPanel, canReadGrammarProgress, nobody } from '../src/lib/payload/access'
import { learnerField } from './grammar-path-fields'

/**
 * When an account agreed that its data goes to an AI provider, and when it withdrew that (#131). Agreeing again adds a
 * row, so that the times with and without consent stay known. Written by `src/lib/ai` only, for the signed-in account:
 * nobody can agree for somebody else, admins neither.
 */
export const AiConsents: CollectionConfig = {
  slug: 'ai-consents',
  access: { admin: canAccessAdminPanel, create: nobody, delete: nobody, read: canReadGrammarProgress, update: nobody },
  admin: {
    defaultColumns: ['learner', 'provider', 'givenAt', 'withdrawnAt'],
    description: 'Who agreed that their data goes to an AI provider. Written by the server when a learner decides.',
    group: 'Learners',
  },
  fields: [
    learnerField,
    { name: 'provider', type: 'text', required: true },
    { name: 'givenAt', type: 'date', required: true },
    { name: 'withdrawnAt', type: 'date' },
  ],
  labels: { plural: 'AI consents', singular: 'AI consent' },
}
