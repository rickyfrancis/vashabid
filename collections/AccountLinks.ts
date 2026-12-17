import type { CollectionConfig } from 'payload'

import { linkKinds } from '../src/features/account-links/kinds'
import { nobody } from '../src/lib/payload/access'

/**
 * The links Vashabid has emailed and nobody has used yet (#107): an account has one reset link, one confirmation
 * link and one invitation (#130) at most. A link holds a secret token; only its hash is stored, so nobody who reads the database can use one.
 *
 * Not fields of `users`: Payload's login and logout write a user back from a copy they read before, which would bring
 * back a link that was used in between. Closed to everybody; `src/features/account-links` reads and writes it.
 */
export const AccountLinks: CollectionConfig = {
  slug: 'account-links',
  access: { create: nobody, delete: nobody, read: nobody, update: nobody },
  admin: { hidden: true },
  fields: [
    { name: 'user', type: 'relationship', maxDepth: 0, relationTo: 'users', required: true },
    { name: 'kind', type: 'select', options: [...linkKinds], required: true },
    { name: 'tokenHash', type: 'text', index: true, required: true, unique: true },
    { name: 'expiresAt', type: 'date', required: true },
    // What became of the email; empty while nobody knows. Only an invitation says, as only there somebody is told (#130).
    { name: 'delivery', type: 'select', options: ['sent', 'refused'] },
  ],
  indexes: [{ fields: ['user', 'kind'], unique: true }],
}
