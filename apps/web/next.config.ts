import type { NextConfig } from 'next';
import { securityHeaders } from './src/lib/security-headers';

// Rewrites are baked in at build time, so a deployed build must know the real API URL.
if (process.env.VERCEL && !process.env.API_URL) {
  throw new Error('API_URL must be set for deployed builds (the Express API base URL).');
}
const apiUrl = process.env.API_URL ?? 'http://localhost:4000';
const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim() ?? '';

const config: NextConfig = {
  reactStrictMode: true,
  // e2e runs its own dev server next to `pnpm dev`; a separate folder keeps their locks apart.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  poweredByHeader: false,
  // @bb/shared ships TypeScript source.
  transpilePackages: ['@bb/shared'],
  // Product, category and collection photos are uploaded to Cloudinary from the admin (Phase 7)
  // and resized on Cloudinary's CDN (components/ui/Image). The built-in optimiser handles the
  // local /brand files, as AVIF where the browser takes it, WebP otherwise.
  // Only the shop's own Cloudinary account once CLOUDINARY_CLOUD_NAME is set (build time).
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
        pathname: cloudName ? `/${cloudName}/**` : '/**',
      },
    ],
  },
  headers: () =>
    Promise.resolve([
      {
        source: '/:path*',
        headers: securityHeaders({
          dev: process.env.NODE_ENV !== 'production',
          analytics: Boolean(process.env.NEXT_PUBLIC_GA_ID),
        }),
      },
    ]),
  // The browser talks only to Next.js; /api/* is proxied so auth cookies stay first-party.
  rewrites: () => Promise.resolve([{ source: '/api/:path*', destination: `${apiUrl}/api/:path*` }]),
};

export default config;
