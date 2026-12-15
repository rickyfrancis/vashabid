import type { CollectionConfig } from 'payload'

import { nobody } from '../src/lib/payload/access'

/**
 * How many emails Vashabid has sent on a UTC day (#107), for the site's daily limit. In the database, as the count has
 * to survive a restart. One row: the next day replaces it.
 */
export const EmailCounts: CollectionConfig = {
  slug: 'email-counts',
  access: { create: nobody, delete: nobody, read: nobody, update: nobody },
  admin: { hidden: true },
  fields: [
    { name: 'day', type: 'text', index: true, required: true, unique: true },
    { name: 'sent', type: 'number', defaultValue: 0, required: true },
  ],
}
