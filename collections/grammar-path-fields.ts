import type { Field } from 'payload'

import { isAdminField } from '../src/lib/payload/access'

/** The learner a result or mark belongs to: stamped from the request, repointed only by an admin. */
export const learnerField: Field = {
  name: 'learner',
  type: 'relationship',
  access: { update: isAdminField },
  admin: { description: 'The learner this belongs to. Set from the request.' },
  hasMany: false,
  index: true,
  label: 'Learner',
  maxDepth: 0,
  relationTo: 'users',
  required: true,
}
