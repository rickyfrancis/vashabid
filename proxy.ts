import { NextRequest, NextResponse } from 'next/server'
import createMiddleware from 'next-intl/middleware'
import { routing } from '@/features/i18n/routing'
import { isPrivateHost, isUploadedImage, plainNotFound } from '@/lib/private-hosts'
import { contentSecurityPolicy, httpsOnlyHeader, isHttpsOnly, permissionsPolicy, tokenPageHeaders } from '@/lib/security-headers'

const localize = createMiddleware(routing)

/** Shows `/admin` as `/en/admin` or `/bn/admin`, which no page has, instead of redirecting there. */
const localizeInPlace = createMiddleware({
  ...routing,
  alternateLinks: false,
  localePrefix: 'never',
})

export default function proxy(request: NextRequest) {
  const response = answer(request)
  // `HTTPS_ONLY` is a setting of the running app, so `next.config.ts`, which is fixed at build, can't do this.
  if (isHttpsOnly(request.headers)) response.headers.set(httpsOnlyHeader.key, httpsOnlyHeader.value)
  return response
}

function answer(request: NextRequest): Response {
  const { pathname } = request.nextUrl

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

const DOWNLOAD = new RegExp(`^/(?:${routing.locales.join('|')})/(?:settings/data|exam/voice-samples/audio(?:/[^/]*)?)$`)

/** The pages a link from an email opens (#107): whoever has their address can use the link. */
const HOLDS_TOKEN = /\/(?:reset-password|confirm-address)\/?$/

/** Files, and addresses that look like one. Next.js answers some of these with a page too, such as `/en/no.such`. */
const NOT_LOCALIZED = /^\/(?:_next|_vercel)|\./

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
    // Everything that can be a page. `/admin` and `/api` have entries of their own.
    '/((?!api(?:/|$)|admin(?:/|$)|_next/static/|_next/image).*)',
    '/admin/:path*',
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
