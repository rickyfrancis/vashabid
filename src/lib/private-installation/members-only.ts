import { NextResponse, type NextRequest } from 'next/server'

import { defaultLocale, locales } from '@/features/i18n/types'
import { RETURN_PARAMETER, returnAddress } from './return-address'
import { SESSION_ENDED } from './session-ended'

/** The pages a visitor needs to become a member or to know who runs the site. Every other address is closed. */
const OPEN_PAGES = new RegExp(
  `^/(?:${locales.join('|')})/(?:confirm-address|forgot-password|invitation|legal-notice|login|privacy|reset-password|terms|weekly-email)/?$`,
)

/**
 * What is no page of the learner's site. Written narrowly: `/x.y/words` would be the words page, in a language called
 * `x.y`. The admin area and the API ask for a session themselves.
 */
const NO_PAGES = /^\/(?:_next\/static\/.+|_next\/image|favicon\.ico|sw\.js|manifest\.webmanifest|build-id\.txt|icons\/[\w.-]+|offline\/(?:en|bn)\.html|gender-images\/[a-z]+\.svg|admin(?:\/.*)?|api\/.+)$/

/** What `next dev` asks for on the way. */
const DEVELOPMENT = /^\/(?:_next\/|__nextjs)/

export function isOpenToEverybody(pathname: string): boolean {
  return (
    OPEN_PAGES.test(pathname) ||
    NO_PAGES.test(pathname) ||
    (process.env.NODE_ENV === 'development' && DEVELOPMENT.test(pathname))
  )
}

/**
 * The answer to somebody who is not signed in, and asks for a page, its data or a server action: sign in first, then
 * come back here. An action is told so, and the page it was called on offers that (`SessionEndBoundary`).
 */
export function signInFirst(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl
  const locale = locales.find((known) => pathname === `/${known}` || pathname.startsWith(`/${known}/`)) ?? defaultLocale
  const wanted = returnAddress(`${pathname}${search}`)
  const back = wanted && wanted !== `/${locale}` ? `?${RETURN_PARAMETER}=${encodeURIComponent(wanted)}` : ''
  const login = `/${locale}/login${back}`

  const headers = { 'cache-control': 'private, no-store' }
  // A redirect would hand the action on to the sign-in page, and leaving would lose the answers the page may hold.
  if (request.headers.has('next-action')) {
    return new NextResponse(SESSION_ENDED, { headers: { ...headers, 'content-type': 'text/plain' }, status: 401 })
  }
  const reads = request.method === 'GET' || request.method === 'HEAD'
  return NextResponse.redirect(new URL(login, request.url), { headers, status: reads ? 307 : 303 })
}
