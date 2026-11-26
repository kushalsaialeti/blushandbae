/**
 * After an admin save, the storefront's cached pages for that area are refreshed so the change
 * shows at once (instead of within the cache time). Which areas a write touches:
 */
export const REFRESH_AREAS = ['content', 'settings', 'catalog'] as const;
export type RefreshArea = (typeof REFRESH_AREAS)[number];

export const REFRESH_PATH = '/admin/storefront-refresh';

export function refreshAreasFor(method: string, path: string): RefreshArea[] {
  if (method === 'GET' || !path.startsWith('/admin/')) return [];
  const area = path.slice('/admin/'.length).split(/[/?]/, 1)[0] ?? '';
  if (area === 'content') return ['content'];
  // Coupons feed the "first order" offer the storefront shows with the settings.
  if (area === 'settings' || area === 'coupons') return ['settings'];
  if (
    ['products', 'categories', 'collections', 'gift-boxes', 'gift-wraps', 'reviews'].includes(area)
  ) {
    return ['catalog'];
  }
  return [];
}
