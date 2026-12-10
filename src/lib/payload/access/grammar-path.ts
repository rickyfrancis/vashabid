import type { Access } from 'payload'

import { getActivePayloadUser } from './values'

/**
 * Exercise results and done marks are the learner's own data: a learner reads
 * only their own, expressed as a `Where` on the `learner` relationship.
 */
const ownOrAll: Access = ({ req }) => {
  const user = getActivePayloadUser(req.user)

  if (!user) return false
  if (user.role === 'admin') return true

  return { learner: { equals: user.id } }
}

const adminOnly: Access = ({ req }) => getActivePayloadUser(req.user)?.role === 'admin'

export const canReadGrammarProgress = ownOrAll
/**
 * Learners write their results and done marks only through the server actions
 * (the server grades each answer; a forged `correct` must not reach the
 * grammar path), which write after checking the learner. Through the API,
 * only admins.
 */
export const canCreateGrammarProgress = adminOnly
export const canUpdateGrammarProgress = adminOnly
export const canDeleteGrammarProgress = adminOnly
