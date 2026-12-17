import type { User } from '@payload-types'

/** What a link in an email can do, once. */
export const linkKinds = ['reset-password', 'confirm-address', 'invitation'] as const
export type LinkKind = (typeof linkKinds)[number]

const HOUR = 60 * 60 * 1000

/** How long a link works. The emails and the pages say these times too. */
export const linkLife: Record<LinkKind, number> = {
  'confirm-address': 3 * 24 * HOUR,
  invitation: 7 * 24 * HOUR,
  'reset-password': HOUR,
}

/** Who can be invited (#130): until somebody has shown that the address is theirs, nobody has the account yet. */
export const mayBeInvited = (user: Pick<User, 'accountStatus' | 'addressConfirmed'>) =>
  user.accountStatus === 'active' && user.addressConfirmed !== true

