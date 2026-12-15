import { NextResponse, type NextRequest } from 'next/server'
import createMiddleware from 'next-intl/middleware'
import { routing } from '@/features/i18n/routing'
import { apiNotFound, isPrivateHost, isUploadedImage } from '@/lib/private-hosts'

const localize = createMiddleware(routing)

export default function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (isUnder('/api', pathname)) {
    const path = pathname.split('/').slice(2)
    const served = isPrivateHost(request.headers) || isUploadedImage(request.method, path)
    return served ? NextResponse.next() : apiNotFound()
  }

  return localize(request)
}

function isUnder(route: string, pathname: string) {
  return pathname === route || pathname.startsWith(`${route}/`)
}

export const config = {
  matcher: [
    '/((?!api(?:/|$)|admin(?:/|$)|_next|_vercel|.*\\..*).*)',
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
