type Environment = Record<string, string | undefined>

/** Who can make an account, from a `SIGNUP` value: everybody, or only those an admin invites. */
export function parseSignupSetting(setting: string | undefined): 'invitation' | 'open' {
  if (!setting || setting === 'open') return 'open'
  if (setting === 'invitation') return 'invitation'
  throw new Error(
    `SIGNUP is not valid: ${JSON.stringify(setting)}. Write "invitation" to let only admins make accounts, or "open" to let ` +
      'everybody sign up. Empty means "open".',
  )
}

/** Whether only members see the site, from a `MEMBERS_ONLY` value. */
export function parseMembersOnly(setting: string | undefined): boolean {
  if (!setting) return false
  if (setting === 'true') return true
  throw new Error(
    `MEMBERS_ONLY is not valid: ${JSON.stringify(setting)}. Write "true" to show the site only to people who are signed in. ` +
      'Leave it empty to show it to everybody.',
  )
}

/** Both are read on every call, so one build serves any setting. */
export const isMembersOnly = (env: Environment = process.env): boolean => parseMembersOnly(env.MEMBERS_ONLY)

/**
 * Whether a visitor can make an account themself. Not on a site for members only, whatever `SIGNUP` says: anybody could
 * become a member, and the site would be open after all.
 */
export const isSignupOpen = (env: Environment = process.env): boolean =>
  parseSignupSetting(env.SIGNUP) === 'open' && !isMembersOnly(env)
