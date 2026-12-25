import { NextRequest, NextResponse } from 'next/server'
import createMiddleware from 'next-intl/middleware'
import { examPath } from '@/features/exams/paths'
import { routing } from '@/features/i18n/routing'
import { isPrivateHost, isUploadedImage, plainNotFound } from '@/lib/private-hosts'
import { isMembersOnly } from '@/lib/private-installation'
import { isOpenToEverybody, signInFirst } from '@/lib/private-installation/members-only'
import {
  contentSecurityPolicy,
  httpsOnlyHeader,
  isHttpsOnly,
  noIndexHeader,
  permissionsPolicy,
  tokenPageHeaders,
} from '@/lib/security-headers'

const localize = createMiddleware(routing)

/** Shows `/admin` as `/en/admin` or `/bn/admin`, which no page has, instead of redirecting there. */
const localizeInPlace = createMiddleware({
  ...routing,
  alternateLinks: false,
  localePrefix: 'never',
})

export default async function proxy(request: NextRequest) {
  const membersOnly = isMembersOnly()
  const answered = answer(request)
  const response = membersOnly && (await isClosed(request, answered)) ? signInFirst(request) : answered
  // These are settings of the running app, so `next.config.ts`, which is fixed at build, can't do this.
  if (isHttpsOnly(request.headers)) response.headers.set(httpsOnlyHeader.key, httpsOnlyHeader.value)
  if (membersOnly) response.headers.set(noIndexHeader.key, noIndexHeader.value)
  return response
}

/**
 * Whether the request has to be refused on a site for members only (#130). Every page, its data and every server action
 * comes through here on its way, on a first visit and on each step within the site, and each time the database is asked.
 */
async function isClosed(request: NextRequest, answered: Response): Promise<boolean> {
  // A redirect, to the address with its language, shows nothing and is followed by a request that is asked again.
  if (isOpenToEverybody(request.nextUrl.pathname) || answered.headers.has('location')) return false
  const { isMember, sessionToken } = await import('@/lib/private-installation/member')
  return !(await isMember(sessionToken(request)))
}

function answer(request: NextRequest): Response {
  const { pathname } = request.nextUrl

  // No page: the headers of `next.config.ts` fit.
  if (/^\/_next\/(?:static\/|image$)/.test(pathname)) return NextResponse.next()

  if (isUnder('/api', pathname)) {
    const path = pathname.split('/').slice(2)
    const served = isPrivateHost(request.headers) || isUploadedImage(request.method, path)
    return served ? NextResponse.next() : plainNotFound()
  }

  if (isUnder('/admin', pathname)) {
    return isPrivateHost(request.headers)
      ? withPagePolicy('admin', request, passOn)
      : withPagePolicy('site', request, siteNotFound)
  }

  // The learner's own data (#106) and the sound of their voice samples (#133) are files: they keep the closed policy of
  // `next.config.ts`.
  if (DOWNLOAD.test(pathname)) return localize(request)

  return withPagePolicy('site', request, NOT_LOCALIZED.test(pathname) ? passOn : localize)
}

const DOWNLOAD = new RegExp(`^/(?:${routing.locales.join('|')})/(?:settings/data|${examPath('dtz-b1', 'voice-samples', 'audio').slice(1)}(?:/[^/]*)?)$`)

/** The pages a link from an email opens (#107, #161): whoever has their address can use the link. */
const HOLDS_TOKEN = /\/(?:reset-password|confirm-address|invitation|weekly-email)\/?$/

/** Files, and addresses that look like one. Next.js answers some of these with a page too, such as `/en/no.such`. */
const NOT_LOCALIZED = /^\/(?:_next|_vercel)|^\/start$|\./

function passOn(request: NextRequest) {
  return NextResponse.next({ request: { headers: request.headers } })
}

/**
 * The answer with the security headers of a page: its content security policy, with a nonce for this one request, and
 * what it may ask the visitor for. `next.config.ts` sends the headers that are the same everywhere.
 */
function withPagePolicy(area: 'admin' | 'site', request: NextRequest, respond: (request: NextRequest) => Response) {
  const development = process.env.NODE_ENV === 'development'
  const policy = contentSecurityPolicy(area, { development, nonce: crypto.randomUUID(), pathname: request.nextUrl.pathname })

  // Next.js reads the nonce from the request. This also replaces a policy a visitor sent.
  request.headers.set('content-security-policy', policy)

  const response = respond(request)
  response.headers.set('content-security-policy', policy)
  response.headers.set('permissions-policy', permissionsPolicy(request.nextUrl.pathname))
  if (HOLDS_TOKEN.test(request.nextUrl.pathname)) {
    for (const { key, value } of tokenPageHeaders) response.headers.set(key, value)
  }
  return response
}

/** The site's not-found page in the visitor's language, under the address they asked for. */
function siteNotFound(request: NextRequest) {
  // Next.js shows no page for this method.
  if (request.method === 'OPTIONS') return plainNotFound()

  // The page only says that there is none: a form or a server action sent along must not run.
  const headers = new Headers(request.headers)
  headers.delete('content-type')
  headers.delete('next-action')

  const page = localizeInPlace(new NextRequest(request.url, { headers }))
  return new NextResponse(null, { headers: page.headers, status: 404 })
}

/** Next.js serves `/admin` as `/admin.rsc` and `/admin.segments/…` too. */
function isUnder(route: string, pathname: string) {
  return pathname === route || pathname.startsWith(`${route}/`) || pathname.startsWith(`${route}.`)
}

export const config = {
  matcher: [
    // Everything that can be a page, and the files. `/admin` and `/api` have entries of their own.
    '/((?!api(?:/|$)|admin(?:/|$)).*)',
    '/admin/:path*',
    // No part of the API: Next.js would run the page `/[locale]` for it, whatever body comes along.
    '/api',
    // All but large and chunked bodies: Next.js cuts a body the proxy sees at 10 MB, and the API would get a broken one.
    // The API's own route file checks every request, those too.
    {
      missing: [
        { key: 'content-length', type: 'header', value: '\\d{8,}' },
        { key: 'transfer-encoding', type: 'header' },
      ],
      source: '/api/:path*',
    },
  ],
}
