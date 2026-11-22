import type { Paise } from '@bb/shared';

export interface SuggestedProduct {
  slug: string;
  name: string;
  price: Paise;
  image?: string | null;
}

export interface SuggestedCategory {
  slug: string;
  name: string;
}

export interface SearchSuggestions {
  products: SuggestedProduct[];
  categories: SuggestedCategory[];
}

export type SuggestFn = (query: string, signal: AbortSignal) => Promise<SearchSuggestions>;

export const MIN_SUGGEST_CHARS = 2;
export const EMPTY_SUGGESTIONS: SearchSuggestions = { products: [], categories: [] };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

/** Narrows an untrusted API payload to SearchSuggestions, dropping malformed entries. */
export function parseSuggestions(data: unknown): SearchSuggestions {
  if (!isRecord(data)) return EMPTY_SUGGESTIONS;
  const products = Array.isArray(data.products) ? data.products : [];
  const categories = Array.isArray(data.categories) ? data.categories : [];
  return {
    products: products.flatMap((p: unknown): SuggestedProduct[] =>
      isRecord(p) &&
      typeof p.slug === 'string' &&
      typeof p.name === 'string' &&
      typeof p.price === 'number'
        ? [
            {
              slug: p.slug,
              name: p.name,
              price: p.price,
              image: typeof p.image === 'string' ? p.image : null,
            },
          ]
        : [],
    ),
    categories: categories.flatMap((c: unknown): SuggestedCategory[] =>
      isRecord(c) && typeof c.slug === 'string' && typeof c.name === 'string'
        ? [{ slug: c.slug, name: c.name }]
        : [],
    ),
  };
}

/** Live suggestions from GET /api/catalog/search/suggest (the catalogue route lands in Phase 2). */
export const fetchSuggestions: SuggestFn = async (query, signal) => {
  const res = await fetch(`/api/catalog/search/suggest?q=${encodeURIComponent(query)}`, {
    signal,
    headers: { accept: 'application/json' },
  });
  if (!res.ok) return EMPTY_SUGGESTIONS;
  return parseSuggestions(await res.json());
};

// ---------- recent searches (this device only) ----------

const RECENT_KEY = 'bb:recent-searches';
const MAX_RECENT = 6;

export function readRecentSearches(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((s): s is string => typeof s === 'string').slice(0, MAX_RECENT)
      : [];
  } catch {
    return [];
  }
}

export function rememberSearch(query: string): string[] {
  const q = query.trim();
  if (!q) return readRecentSearches();
  const next = [
    q,
    ...readRecentSearches().filter((s) => s.toLowerCase() !== q.toLowerCase()),
  ].slice(0, MAX_RECENT);
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: recent searches are a convenience only.
  }
  return next;
}

export function clearRecentSearches(): void {
  try {
    window.localStorage.removeItem(RECENT_KEY);
  } catch {
    // ignore
  }
}

export function searchHref(query: string): string {
  return `/search?q=${encodeURIComponent(query.trim())}`;
}
