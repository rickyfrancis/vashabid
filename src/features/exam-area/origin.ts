/**
 * Where a page was opened from (#170): the exam plan opens word review, grammar and shadowing with `?from=exam`, and those
 * pages then stand in the exam frame with a way back. Only names on this list count, so the value can never be an
 * address to go to.
 */
export const ORIGIN_PARAMETER = 'from'
const origins = ['exam'] as const
export type Origin = (typeof origins)[number]

/** The origin a query value names; null for anything else, a list of values too. */
export function originOf(value: unknown): Origin | null {
  return typeof value === 'string' && (origins as readonly string[]).includes(value) ? (value as Origin) : null
}

export const withOrigin = (href: string, origin: Origin = 'exam') => `${href}${href.includes('?') ? '&' : '?'}${ORIGIN_PARAMETER}=${origin}`

/** The pages that may stand in the exam frame when they come from the plan. */
export const framedPages = ['/review', '/grammar/', '/shadowing'] as const
export const isFramedPage = (pathname: string) => framedPages.some((page) => (page.endsWith('/') ? pathname.startsWith(page) : pathname === page))
