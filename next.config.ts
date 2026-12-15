import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'
import path from 'path'
import { fileURLToPath } from 'url'

import { commonHeaders, httpsOnlyHeader } from './src/lib/security-headers'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)
const withNextIntl = createNextIntlPlugin('./src/features/i18n/request.ts')

const nextConfig: NextConfig = {
  // The project keeps its own AGENTS.md; `next dev` must not write to it.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Pages get their own content security policy in `proxy.ts`, which replaces the one from here.
  headers: async () => [
    { headers: commonHeaders, source: '/:path*' },
    {
      // The proxy that ends TLS says so here. With several in a row, the first entry is the visitor's connection.
      has: [{ key: 'x-forwarded-proto', type: 'header', value: '[Hh][Tt][Tt][Pp][Ss](?:\\s*,.*)?' }],
      headers: [httpsOnlyHeader],
      source: '/:path*',
    },
  ],
  images: {
    localPatterns: [
      {
        pathname: '/api/media/file/**',
      },
    ],
  },
  poweredByHeader: false,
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

export default withPayload(withNextIntl(nextConfig), {
  devBundleServerPackages: false,
})
