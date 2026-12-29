import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'
import path from 'path'
import { fileURLToPath } from 'url'

import { oldExamRedirects, oldExamRewrites } from './src/features/exams/redirects'
import { commonHeaders } from './src/lib/security-headers'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)
const withNextIntl = createNextIntlPlugin('./src/features/i18n/request.ts')

// One name for this build (#169), set once: the processes of a build inherit it.
process.env.APP_BUILD_ID ||= Date.now().toString(36)

const nextConfig: NextConfig = {
  env: { APP_BUILD_ID: process.env.APP_BUILD_ID },
  // The project keeps its own AGENTS.md; `next dev` must not write to it.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // A page seen in the last five minutes is shown at once and then brought up to date (#190, `native-navigation`).
    staleTimes: { dynamic: 300, static: 300 },
  },
  // Pages get their own content security policy in `proxy.ts`, which replaces the one from here.
  headers: async () => [{ headers: commonHeaders, source: '/:path*' }],
  images: {
    localPatterns: [
      {
        pathname: '/api/media/file/**',
      },
    ],
  },
  // `next dev` writes each Server Action with its arguments by default. A position is among them (#257), which belongs
  // in no log.
  logging: { serverFunctions: false },
  poweredByHeader: false,
  redirects: async () => oldExamRedirects,
  rewrites: async () => ({ afterFiles: [], beforeFiles: oldExamRewrites, fallback: [] }),
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }

    return webpackConfig
  },
  turbopack: {
    root: path.resolve(dirname),
  },
}

const config = withPayload(withNextIntl(nextConfig), {
  devBundleServerPackages: false,
})

// For any dynamic stale time Payload has its admin refresh itself on every step, which empties a form being filled in.
// The admin's pages are never kept (their `unstable_dynamicStaleTime` is 0), so it has nothing to refresh away (#190).
config.env = { ...config.env, NEXT_PUBLIC_ENABLE_ROUTER_CACHE_REFRESH: 'false' }

export default config
