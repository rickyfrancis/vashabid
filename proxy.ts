import { NextRequest, NextResponse } from 'next/server'
import createMiddleware from 'next-intl/middleware'
import { routing } from '@/features/i18n/routing'
import { isPrivateHost, isUploadedImage, plainNotFound } from '@/lib/private-hosts'

const localize = createMiddleware(routing)

/** Shows `/admin` as `/en/admin` or `/bn/admin`, which no page has, instead of redirecting there. */
const localizeInPlace = createMiddleware({
  ...routing,
  alternateLinks: false,
  localePrefix: 'never',
})

export default function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (isUnder('/api', pathname)) {
    const path = pathname.split('/').slice(2)
    const served = isPrivateHost(request.headers) || isUploadedImage(request.method, path)
    return served ? NextResponse.next() : plainNotFound()
  }

  if (isUnder('/admin', pathname)) {
    return isPrivateHost(request.headers) ? NextResponse.next() : siteNotFound(request)
  }

  return localize(request)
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
    '/((?!api(?:/|$)|admin(?:/|$)|_next|_vercel|.*\\..*).*)',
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
