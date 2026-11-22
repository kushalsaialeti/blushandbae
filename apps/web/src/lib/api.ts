/**
 * Browser-side API calls (same origin: Next proxies /api to the API, so cookies stay
 * first-party). Writes carry the x-bb-client CSRF header. Errors are typed.
 */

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

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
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
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) throw toError(res.status, data);
  return data as T;
}

export const api = {
  get: <T>(path: string, signal?: AbortSignal) => request<T>('GET', path, undefined, signal),
  post: <T>(path: string, body: unknown = {}, signal?: AbortSignal) =>
    request<T>('POST', path, body, signal),
};
