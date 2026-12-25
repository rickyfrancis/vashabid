import type { ExamKey } from '@/features/exams/registry'
import { examOfAddress } from '@/features/exams/tabs'

/**
 * Where a page was opened from (#170): the exam plan on Today opens pages elsewhere with `?from=`, and those then show a
 * way back; word review, grammar and shadowing also stand in the exam frame. An origin names an exam and a page of it
 * (#216). Only names on this list count, so the value can never be an address to go to.
 */
export const ORIGIN_PARAMETER = 'from'
export const origins = {
  /** The name of before #216: in bookmarks, pages kept open and the links of the plan into the site. */
  exam: { exam: 'dtz-b1', page: 'today' },
  today: { exam: 'dtz-b1', page: 'today' },
} as const satisfies Record<string, { exam: ExamKey; page: 'today' }>
export type Origin = keyof typeof origins

/** The origin a query value names; null for anything else, a list of values too. */
export function originOf(value: unknown): Origin | null {
  return typeof value === 'string' && Object.hasOwn(origins, value) ? (value as Origin) : null
}

export function withOrigin(href: string, origin: Origin = 'exam'): string {
  const [path, hash] = href.split('#')
  return `${path}${path.includes('?') ? '&' : '?'}${ORIGIN_PARAMETER}=${origin}${hash ? `#${hash}` : ''}`
}

/** The pages that may stand in the exam frame when they come from the plan. */
export const framedPages = ['/review', '/grammar/', '/shadowing'] as const
export const isFramedPage = (pathname: string) => framedPages.some((page) => (page.endsWith('/') ? pathname.startsWith(page) : pathname === page))

/** A link to `href` on a page opened with `from`: it keeps the origin where the page it leads to shows a way back by it. */
export function keptFrom(href: string, from: unknown): string {
  const origin = originOf(from)
  const path = href.split(/[?#]/)[0]
  return origin && (isFramedPage(path) || examOfAddress(path) === 'lid') ? withOrigin(href, origin) : href
}
