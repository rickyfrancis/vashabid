/** What a link in an email can do, once. */
export const linkKinds = ['reset-password', 'confirm-address'] as const
export type LinkKind = (typeof linkKinds)[number]

const HOUR = 60 * 60 * 1000

/** How long a link works. The emails and the pages say these times too. */
export const linkLife: Record<LinkKind, number> = { 'confirm-address': 3 * 24 * HOUR, 'reset-password': HOUR }

