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
  // Publishing refreshes the shop from the API (which records whether it worked, and retries);
  // drafts, reviews, schedules, discards and restores don't change the shop.
  if (area === 'content') return [];
  // A new focal point or a replaced file rewrites catalogue links (content only in drafts).
  if (area === 'media') {
    const changesLinks =
      (method === 'PATCH' && /^\/admin\/media\/[\w-]+$/.test(path)) ||
      /^\/admin\/media\/[\w-]+\/replace$/.test(path);
    return changesLinks ? ['catalog'] : [];
  }
  // Previews and copies (always drafts) don't change the shop; a landing refreshes its own page.
  if (
    path === '/admin/collections/preview' ||
    isLandingSave(path) ||
    /^\/admin\/products\/[\w-]+\/duplicate$/.test(path)
  ) {
    return [];
  }
  // Coupons feed the "first order" offer the storefront shows with the settings.
  if (area === 'settings' || area === 'coupons') return ['settings'];
  if (
    ['products', 'categories', 'collections', 'gift-boxes', 'gift-wraps', 'reviews'].includes(area)
  ) {
    return ['catalog'];
  }
  return [];
}

/**
 * Single-page tags a save may refresh instead of a whole area: one collection's page
 * (`collection:<slug>`), after its landing sections change. Anything else is ignored.
 */
export function refreshTagsOf(body: unknown): string[] {
  if (typeof body !== 'object' || body === null || !('tags' in body)) return [];
  const { tags } = body;
  if (!Array.isArray(tags)) return [];
  return [
    ...new Set(
      tags.filter(
        (t): t is string =>
          typeof t === 'string' &&
          /^collection:[a-z0-9]+(?:-[a-z0-9]+)*$/.test(t) &&
          t.length < 120,
      ),
    ),
  ].slice(0, 20);
}

/** A landing save changes only that collection's page; the editor refreshes its tag itself. */
export const isLandingSave = (path: string) => /^\/admin\/collections\/[\w-]+\/landing$/.test(path);
