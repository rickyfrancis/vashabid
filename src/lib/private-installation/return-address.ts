import { locales } from '@/features/i18n/types'

const OF_THE_SITE = new RegExp(`^/(?:${locales.join('|')})(?:/|$)`)
const MAX_LENGTH = 2000

/** The search parameter of the sign-in page that holds the address. */
export const RETURN_PARAMETER = 'next'

/**
 * The address to return to after signing in, if it is a page of this site; null for anything else. It comes from the
 * visitor, so it is read as a browser reads it, and only what the browser would make of it counts.
 */
export function returnAddress(value: unknown): null | string {
  if (typeof value !== 'string' || value.length > MAX_LENGTH || !value.startsWith('/')) return null

  const site = 'http://site.invalid'
  if (!URL.canParse(value, site)) return null
  const { origin, pathname, search } = new URL(value, site)
  // `/.//host` has this origin, but its path alone would be read as another host.
  return origin === site && OF_THE_SITE.test(pathname) ? `${pathname}${search}` : null
}
