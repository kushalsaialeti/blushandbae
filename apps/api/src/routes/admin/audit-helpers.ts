import type { Request } from 'express';
import { writeAudit } from '../../lib/audit';
import { currentAdmin } from '../../lib/auth';
import type { RouteContext } from '../context';

/** Records an admin write with only the fields that changed (section 11.4). */
export async function audit(
  ctx: RouteContext,
  req: Request,
  action: string,
  entity: string,
  entityId: string | null,
  data: Record<string, unknown> | null = null,
): Promise<void> {
  const admin = currentAdmin(req);
  await writeAudit(ctx.db, {
    actor: { id: admin.id, email: admin.email },
    action,
    entity,
    entityId,
    data,
    ip: req.ip ?? null,
  });
}

/** `{ field: { from, to } }` for every key whose value differs (deep-compared as JSON). */
export function changes<T extends object>(
  before: T,
  after: T,
  keys: readonly (keyof T)[],
  hidden: readonly (keyof T)[] = [],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) {
      out[String(k)] = hidden.includes(k) ? 'changed' : { from: before[k], to: after[k] };
    }
  }
  return out;
}

export function isUniqueViolation(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  if ('code' in err && err.code === '23505') return true;
  // Drizzle wraps driver errors: the original is on `cause`.
  return 'cause' in err && isUniqueViolation(err.cause);
}
