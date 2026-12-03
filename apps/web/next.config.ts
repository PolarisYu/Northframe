import type { NextConfig } from 'next'
import { designPreviewsEnabled } from './lib/design'

const development = process.env.NODE_ENV === 'development'
const serviceOrigin = process.env.NORTHFRAME_DEV_SERVICE_ORIGIN ?? 'http://127.0.0.1:4100'

const nextConfig: NextConfig = {
  ...(development ? {} : { output: 'export' }),
  ...(process.env.NORTHFRAME_ASSET_PREFIX ? { assetPrefix: process.env.NORTHFRAME_ASSET_PREFIX } : {}),
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  reactStrictMode: true,
  trailingSlash: true,
  pageExtensions: designPreviewsEnabled
    ? ['tsx', 'ts', 'jsx', 'js', 'preview.tsx']
    : ['tsx', 'ts', 'jsx', 'js'],
  transpilePackages: ['@northframe/content'],
  ...(development
    ? {
        rewrites: async () => [
          {
            source: '/api/:path*',
            destination: `${serviceOrigin}/api/:path*`,
          },
        ],
      }
    : {}),
}

export default nextConfig
