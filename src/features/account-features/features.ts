import type { User } from '@payload-types'

/** Parts of the site that an admin switches on for one account (#130). Off for everybody until then, admins too. */
export const accountFeatures = ['exam', 'ai'] as const
export type AccountFeature = (typeof accountFeatures)[number]

/**
 * Whether an account has a feature. Ask with the user of `getSession()`, `payload.auth()` or `req.user`: they are read
 * from the database on every request, so a change counts from the next one.
 */
export function hasFeature(
  user: null | Partial<Pick<User, 'accountStatus' | 'features'>> | undefined,
  feature: AccountFeature,
): boolean {
  return user?.accountStatus === 'active' && user.features?.includes(feature) === true
}
