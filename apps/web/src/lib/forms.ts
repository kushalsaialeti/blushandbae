/**
 * Field errors for forms validated with the shared zod schemas (rule 5: one validation source).
 */
import { ClientApiError } from './api';

export type FieldErrors = Partial<Record<string, string>>;

/** The first message per field path ("contact.name", "password", …). */
/** Any zod error (structural, so the web app needs no direct zod dependency). */
export function zodErrors(error: {
  issues: readonly { path: readonly PropertyKey[]; message: string }[];
}): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join('.') || '_';
    out[key] ??= issue.message;
  }
  return out;
}

/** API 400s carry per-field messages; anything else becomes a form-level message. */
export function apiErrors(err: unknown): { fields: FieldErrors; message: string | null } {
  if (err instanceof ClientApiError) {
    if (err.fields) {
      const fields: FieldErrors = {};
      for (const [k, msgs] of Object.entries(err.fields)) fields[k] = msgs[0];
      return { fields, message: err.code === 'validation' ? null : err.message };
    }
    return { fields: {}, message: err.message };
  }
  return { fields: {}, message: 'Something went wrong. Please try again.' };
}

/** Moves focus to the first field with an error (ids in form order). */
export function focusFirstError(errors: FieldErrors, ids: Record<string, string>): void {
  const first = Object.keys(ids).find((k) => errors[k]);
  const id = first ? ids[first] : undefined;
  if (id) document.getElementById(id)?.focus();
}
