/**
 * Browser-side API calls (same origin: Next proxies /api to the API, so cookies stay
 * first-party). Writes carry the x-bb-client CSRF header. Errors are typed.
 */
import { REFRESH_PATH, refreshAreasFor } from './storefront-refresh';

export class ClientApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string[]>,
    /** Structured extras from the API (e.g. line problems or a new quote on a 409). */
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ClientApiError';
  }
}

function toError(status: number, body: unknown): ClientApiError {
  if (typeof body === 'object' && body !== null && 'error' in body) {
    const e = body.error;
    if (typeof e === 'object' && e !== null && 'message' in e && 'code' in e) {
      const fields =
        'fields' in e && typeof e.fields === 'object' && e.fields !== null
          ? (e.fields as Record<string, string[]>)
          : undefined;
      const details = 'details' in e ? e.details : undefined;
      return new ClientApiError(status, String(e.code), String(e.message), fields, details);
    }
  }
  return new ClientApiError(status, 'network', 'Something went wrong. Please try again.');
}

async function send(
  method: string,
  path: string,
  body: unknown,
  signal: AbortSignal | undefined,
): Promise<Response> {
  try {
    return await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      signal,
      headers: {
        accept: 'application/json',
        ...(method === 'GET' ? {} : { 'content-type': 'application/json', 'x-bb-client': 'web' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ClientApiError(0, 'network', 'You seem to be offline. Please check your connection.');
  }
}

const refreshing = new Map<'customer' | 'admin', Promise<boolean>>();

/**
 * Renews the 15-minute access cookie from the refresh cookie (one request at a time per
 * audience). Customers and admins have separate cookies and refresh endpoints.
 */
export function refreshSession(audience: 'customer' | 'admin' = 'customer'): Promise<boolean> {
  const pending = refreshing.get(audience);
  if (pending) return pending;
  const next = send(
    'POST',
    audience === 'admin' ? '/admin/auth/refresh' : '/auth/refresh',
    {},
    undefined,
  )
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      refreshing.delete(audience);
    });
  refreshing.set(audience, next);
  return next;
}

function audienceOf(path: string): 'customer' | 'admin' | null {
  // The account, placing and paying for orders: all need the customer session.
  if (path.startsWith('/me') || path.startsWith('/orders') || path.startsWith('/payments')) {
    return 'customer';
  }
  if (path.startsWith('/admin') && !path.startsWith('/admin/auth/login')) return 'admin';
  return null;
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  let res = await send(method, path, body, signal);
  // Account and admin calls: an expired access cookie is renewed once, then retried.
  const audience = audienceOf(path);
  if (
    res.status === 401 &&
    audience &&
    path !== '/admin/auth/refresh' &&
    (await refreshSession(audience))
  ) {
    res = await send(method, path, body, signal);
  }
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) throw toError(res.status, data);
  // An admin save: refresh the storefront's cached pages for that area (best effort).
  const areas = refreshAreasFor(method, path);
  if (areas.length) void send('POST', REFRESH_PATH, { areas }, undefined).catch(() => undefined);
  return data as T;
}

/** A file from an admin GET (e.g. the products CSV), renewing an expired session once. */
async function download(path: string): Promise<Blob> {
  let res = await send('GET', path, undefined, undefined);
  if (res.status === 401 && (await refreshSession('admin'))) {
    res = await send('GET', path, undefined, undefined);
  }
  if (!res.ok) throw toError(res.status, await res.json().catch(() => null));
  return res.blob();
}

export const api = {
  download,
  get: <T>(path: string, signal?: AbortSignal) => request<T>('GET', path, undefined, signal),
  post: <T>(path: string, body: unknown = {}, signal?: AbortSignal) =>
    request<T>('POST', path, body, signal),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, body),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
  delete: <T>(path: string) => request<T>('DELETE', path, {}),
};
