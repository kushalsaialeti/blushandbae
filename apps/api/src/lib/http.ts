/**
 * HTTP helpers: one error type, zod parsing with field errors, and the JSON error shape
 * `{ error: { code, message, fields? } }` (section 10).
 */
import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { Logger } from 'pino';
import type { z } from 'zod';

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string[]>;
    /** Structured extras, e.g. the line problems or the new quote on a 409. */
    details?: unknown;
  };
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string[]>,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export const badRequest = (message: string, code = 'bad_request') =>
  new HttpError(400, code, message);
export const unauthorized = (message = 'Please sign in.', code = 'unauthorized') =>
  new HttpError(401, code, message);
export const forbidden = (message = 'You don’t have access to this.', code = 'forbidden') =>
  new HttpError(403, code, message);
export const notFound = (message = 'Not found.') => new HttpError(404, 'not_found', message);
export const conflict = (message: string, code = 'conflict') => new HttpError(409, code, message);

/** Validates `data` with a shared zod schema; throws a 400 with per-field messages. */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const fields: Record<string, string[]> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.length ? issue.path.map(String).join('.') : '_';
    (fields[key] ??= []).push(issue.message);
  }
  const first = result.error.issues[0]?.message ?? 'Please check the highlighted fields.';
  throw new HttpError(400, 'validation', first, fields);
}

export const notFoundHandler: RequestHandler = (_req, res) => {
  const body: ApiErrorBody = { error: { code: 'not_found', message: 'Not found.' } };
  res.status(404).json(body);
};

function isBodyParseError(err: unknown): boolean {
  return (
    typeof err === 'object' && err !== null && 'type' in err && err.type === 'entity.parse.failed'
  );
}

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err: unknown, req, res, _next) => {
    if (err instanceof HttpError) {
      const body: ApiErrorBody = {
        error: {
          code: err.code,
          message: err.message,
          ...(err.fields ? { fields: err.fields } : {}),
          ...(err.details === undefined ? {} : { details: err.details }),
        },
      };
      res.status(err.status).json(body);
      return;
    }
    if (isBodyParseError(err)) {
      const body: ApiErrorBody = { error: { code: 'bad_json', message: 'Invalid JSON body.' } };
      res.status(400).json(body);
      return;
    }
    // Log the failure without request bodies (they can hold personal data).
    logger.error({ err, method: req.method, path: req.path }, 'unhandled error');
    const body: ApiErrorBody = {
      error: { code: 'internal', message: 'Something went wrong. Please try again.' },
    };
    res.status(500).json(body);
  };
}

/** Writes need `x-bb-client: web` (CSRF guard, section 10). The Razorpay webhook is exempt. */
export function csrfGuard(exemptPaths: readonly string[]): RequestHandler {
  const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);
  return (req, _res, next) => {
    if (SAFE.has(req.method) || exemptPaths.includes(req.path)) {
      next();
      return;
    }
    if (req.get('x-bb-client') !== 'web') {
      next(forbidden('Missing client header.', 'csrf'));
      return;
    }
    next();
  };
}

/** Public catalogue responses can be cached briefly by browsers and the CDN. */
export const publicCache =
  (seconds = 60): RequestHandler =>
  (_req, res, next) => {
    res.set('Cache-Control', `public, max-age=${seconds}, stale-while-revalidate=${seconds * 5}`);
    next();
  };
