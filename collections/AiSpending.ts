import type { CollectionConfig } from 'payload'

import { nobody } from '../src/lib/payload/access'

/**
 * What the whole installation has spent on AI this month (#131), for its monthly limit: one row for each request, without
 * the account, as the money stays spent when an account is deleted. The next month replaces them.
 */
export const AiSpending: CollectionConfig = {
  slug: 'ai-spending',
  access: { create: nobody, delete: nobody, read: nobody, update: nobody },
  admin: { hidden: true },
  fields: [
    { name: 'month', type: 'text', index: true, required: true },
    /** The highest possible cost while the request runs, and for good if nobody learns the real one. */
    { name: 'costUsd', type: 'number', required: true },
  ],
  timestamps: false,
}
