import type { MetadataRoute } from 'next';
import { absoluteUrl } from '@/lib/site';

/** Shop pages are crawlable; personal, transactional and admin pages are not. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/admin',
        '/account',
        '/checkout',
        '/bag',
        '/orders',
        '/wishlist',
        '/search',
        '/login',
        '/register',
        '/forgot-password',
        '/reset-password',
        '/styleguide',
        '/api',
      ],
    },
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}
