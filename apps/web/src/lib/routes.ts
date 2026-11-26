/**
 * Which pages exist (rule 7: every link works). Policy pages exist only once published from the
 * admin (website content → pages & policies), so links to them need the published list.
 */
import type { PolicySlug } from '@bb/shared';

const NOT_BUILT_YET: readonly string[] = [];

function pathOf(href: string): string {
  return href.split(/[?#]/, 1)[0] ?? href;
}

/** True when `href` points at a page that exists today. Without `published`, no policy is. */
export function isLive(href: string, published: readonly PolicySlug[] = []): boolean {
  const path = pathOf(href);
  if (NOT_BUILT_YET.some((p) => path === p || path.startsWith(`${p}/`))) return false;
  if (path.startsWith('/policies/')) {
    const slug = path.slice('/policies/'.length);
    return (published as readonly string[]).includes(slug);
  }
  return true;
}

/** `href` when the page exists, otherwise null (render nothing). */
export function liveHref(href: string, published: readonly PolicySlug[] = []): string | null {
  return isLive(href, published) ? href : null;
}

export function liveLinks<T extends { href: string }>(
  links: readonly T[],
  published: readonly PolicySlug[] = [],
): T[] {
  return links.filter((l) => isLive(l.href, published));
}
