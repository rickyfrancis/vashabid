import type { CollectionConfig, NumberField } from 'payload'

import { providerOutcomes } from '../src/lib/ai/provider'
import { purposes } from '../src/lib/ai/types'
import { canAccessAdminPanel, canReadGrammarProgress, nobody } from '../src/lib/payload/access'
import { learnerField } from './grammar-path-fields'

const amount = (name: string, description?: string): NumberField => ({ name, type: 'number', admin: { description }, defaultValue: 0, min: 0, required: true })

/**
 * What an account has used the AI for (#131): one row for each request to a provider, never with anything of its
 * content. It limits what an account may cost on a day. Written by `src/lib/ai` only; a learner reads their own.
 *
 * A row is there before its request, with the highest possible cost and the outcome `started`.
 */
export const AiUsage: CollectionConfig = {
  slug: 'ai-usage',
  access: { admin: canAccessAdminPanel, create: nobody, delete: nobody, read: canReadGrammarProgress, update: nobody },
  admin: {
    defaultColumns: ['learner', 'day', 'purpose', 'model', 'costUsd', 'outcome'],
    description: 'Each request to an AI provider, without its content. Written by the server.',
    group: 'Learners',
  },
  fields: [
    learnerField,
    { name: 'day', type: 'text', admin: { description: 'The UTC day, such as 2026-12-17.' }, required: true },
    { name: 'purpose', type: 'select', options: [...purposes], required: true },
    // Texts, so that another provider needs no migration.
    { name: 'provider', type: 'text', required: true },
    { name: 'model', type: 'text', required: true },
    amount('inputTokens', 'Without those of the provider’s cache.'),
    amount('outputTokens'),
    amount('cacheReadTokens'),
    amount('cacheWriteTokens'),
    amount('costUsd', 'US dollars. The highest possible cost while the request runs, and when nobody can tell what it cost.'),
    { name: 'outcome', type: 'select', options: ['started', ...providerOutcomes, 'invalid-answer'], required: true },
    {
      name: 'work',
      type: 'text',
      admin: { description: 'The graded work it was for, as its table and id, such as exam_submissions:12. Empty for others.' },
      index: true,
    },
  ],
  labels: { plural: 'AI usage', singular: 'AI usage' },
  indexes: [{ fields: ['learner', 'day'] }],
}
