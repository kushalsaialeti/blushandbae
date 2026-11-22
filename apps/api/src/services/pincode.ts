/**
 * City/state for a pincode (checkout autofill, section 5.5) from India Post's public API. It is a
 * convenience: any failure returns null and the shopper types city and state themselves.
 */
import type { PincodeLookupResponse } from '@bb/shared';

export type PincodeLookup = (pincode: string) => Promise<PincodeLookupResponse | null>;

const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 5000;

/** Narrows India Post's answer: [{ Status: "Success", PostOffice: [{ District, State }] }]. */
export function parseIndiaPost(pincode: string, body: unknown): PincodeLookupResponse | null {
  if (!Array.isArray(body)) return null;
  const first: unknown = body[0];
  if (typeof first !== 'object' || first === null) return null;
  if (!('Status' in first) || first.Status !== 'Success') return null;
  if (!('PostOffice' in first) || !Array.isArray(first.PostOffice)) return null;
  const office: unknown = first.PostOffice[0];
  if (typeof office !== 'object' || office === null) return null;
  const district = 'District' in office ? office.District : null;
  const state = 'State' in office ? office.State : null;
  if (typeof district !== 'string' || typeof state !== 'string' || !district || !state) {
    return null;
  }
  return { pincode, city: district.trim().slice(0, 80), state: state.trim().slice(0, 80) };
}

export function createPincodeLookup(
  baseUrl: string,
  fetchImpl: typeof fetch = fetch,
  now: () => number = Date.now,
): PincodeLookup {
  const cache = new Map<string, { value: PincodeLookupResponse | null; at: number }>();
  return async (pincode) => {
    if (!baseUrl) return null;
    const hit = cache.get(pincode);
    if (hit && now() - hit.at < TTL_MS) return hit.value;
    let value: PincodeLookupResponse | null = null;
    try {
      const res = await fetchImpl(`${baseUrl}${pincode}`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(2500),
      });
      if (res.ok) value = parseIndiaPost(pincode, await res.json());
    } catch {
      // Network trouble: don't cache, try again next time.
      return null;
    }
    if (cache.size >= MAX_ENTRIES) cache.clear();
    cache.set(pincode, { value, at: now() });
    return value;
  };
}
