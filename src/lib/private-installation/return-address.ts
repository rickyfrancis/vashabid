import { examPath } from '@/features/exams/paths'
import { movedAddress } from '@/features/exams/redirects'
import { locales, type Locale } from '@/features/i18n/types'

const OF_THE_SITE = new RegExp(`^/(?:${locales.join('|')})(?:/|$)`)
/** Files, with the pages that offer them. The person would stay on the sign-in page, and it would look as if nothing had happened. */
const DOWNLOAD = new RegExp(`^(/[^/]+(?:/settings(?=/data/?$)|${examPath('dtz-b1', 'voice-samples')}(?=/audio(?:/|$))))`)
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
  if (origin !== site || !OF_THE_SITE.test(pathname)) return null
  // A tab from before the exams moved (#215) asks to come back to its old address.
  const today = movedAddress(pathname)
  return DOWNLOAD.exec(today)?.[1] ?? `${today}${search}`
}

/** The language of an address with what follows it: a path, a query or nothing. */
const LANGUAGE = new RegExp(`^/(?:${locales.join('|')})(?=[/?#]|$)`)

/** A page of this site in another language. */
export const inLanguage = (address: string, locale: Locale) => address.replace(LANGUAGE, `/${locale}`)
