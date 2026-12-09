import type { Access } from 'payload'

import { getActivePayloadUser } from './values'

/**
 * Review cards and the review log are the learner's own data, like the
 * vocabulary: everyone but an admin reaches only their own, expressed as a
 * `Where` on the `learner` relationship.
 */
const ownOrAll: Access = ({ req }) => {
  const user = getActivePayloadUser(req.user)

  if (!user) return false
  if (user.role === 'admin') return true

  return { learner: { equals: user.id } }
}

/** Who owns a card or a log entry is not the caller's choice: `forceReviewOwner` stamps it. */
const signedIn: Access = ({ req }) => Boolean(getActivePayloadUser(req.user))

export const canReadReviewCards = ownOrAll
export const canUpdateReviewCards = ownOrAll
export const canCreateReviewCards = signedIn
export const canDeleteReviewCards: Access = ({ req }) =>
  getActivePayloadUser(req.user)?.role === 'admin'

/** The review log is append-only: answers are added and read, never changed or removed. */
export const canReadReviewLogs = ownOrAll
export const canCreateReviewLogs = signedIn
export const nobody: Access = () => false
