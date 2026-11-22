/**
 * Which sitemap pages exist yet (rule 7: every link works). Links to a page that a later phase
 * builds stay hidden until that page ships; each phase deletes its entries from this list.
 */
import { isPolicyPublished, isPolicySlug } from './policies';

const NOT_BUILT_YET = [
  '/account', // Phase 6
] as const;

function pathOf(href: string): string {
  return href.split(/[?#]/, 1)[0] ?? href;
}

/** True when `href` points at a page that exists today. */
export function isLive(href: string): boolean {
  const path = pathOf(href);
  if (NOT_BUILT_YET.some((p) => path === p || path.startsWith(`${p}/`))) return false;
  if (path.startsWith('/policies/')) {
    const slug = path.slice('/policies/'.length);
    return isPolicySlug(slug) && isPolicyPublished(slug);
  }
  return true;
}

/** `href` when the page exists, otherwise null (render nothing). */
export function liveHref(href: string): string | null {
  return isLive(href) ? href : null;
}

export function liveLinks<T extends { href: string }>(links: readonly T[]): T[] {
  return links.filter((l) => isLive(l.href));
}
