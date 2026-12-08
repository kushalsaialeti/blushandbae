/**
 * Server-to-server calls between the API and the storefront carry the shared
 * INTERNAL_API_SECRET (`x-bb-internal`). Server-only; compared in constant time.
 */
import { createHash, timingSafeEqual } from 'node:crypto';

export function sameSecret(given: string | null | undefined, secret: string | undefined): boolean {
  if (!given || !secret) return false;
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(secret).digest();
  return timingSafeEqual(a, b);
}
