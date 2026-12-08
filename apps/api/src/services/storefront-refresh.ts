/**
 * Asks the storefront (Next.js) to drop its cached website content after a publish, so the shop
 * shows it at once. The API calls the storefront's own route server to server, signed with the
 * shared INTERNAL_API_SECRET; the outcome is stored on each published block (`refresh_state`), so
 * the admin can see a refresh that didn't happen and retry it. Tests pass a fake.
 */
import type { Env } from '../env';

export type RefreshOutcome = { ok: true } | { ok: false; error: string };

export interface StorefrontRefresher {
  /** Refreshes the storefront's website content. Never throws. */
  refreshContent: () => Promise<RefreshOutcome>;
}

/** Long enough for a cold storefront, short enough not to hold up the publish response. */
const TIMEOUT_MS = 8_000;

export function createStorefrontRefresher(
  env: Pick<Env, 'WEB_ORIGIN' | 'INTERNAL_API_SECRET'>,
  fetchImpl: typeof fetch = fetch,
): StorefrontRefresher {
  return {
    async refreshContent() {
      const secret = env.INTERNAL_API_SECRET;
      if (!secret) {
        return {
          ok: false,
          error:
            'The API can’t tell the shop to refresh: INTERNAL_API_SECRET isn’t set (set the same value in both apps).',
        };
      }
      try {
        const res = await fetchImpl(new URL('/api/internal/storefront-refresh', env.WEB_ORIGIN), {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json',
            'x-bb-internal': secret,
          },
          body: JSON.stringify({ areas: ['content'] }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
          redirect: 'error',
        });
        if (res.ok) return { ok: true };
        return { ok: false, error: `The shop answered ${String(res.status)}.` };
      } catch (err: unknown) {
        const timedOut = err instanceof DOMException && err.name === 'TimeoutError';
        return {
          ok: false,
          error: timedOut ? 'The shop didn’t answer in time.' : 'The shop couldn’t be reached.',
        };
      }
    },
  };
}
