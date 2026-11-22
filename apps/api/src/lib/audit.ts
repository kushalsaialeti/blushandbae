import type { Db } from '../db/client';
import { auditLogs } from '../db/schema';

export interface AuditEntry {
  actor: { id: string; email: string };
  action: string;
  entity: string;
  entityId?: string | null;
  /** Only the changed fields; never passwords or tokens. */
  data?: Record<string, unknown> | null;
  ip?: string | null;
}

/** Records an admin sign-in or write. Only the super admin can read the audit log. */
export async function writeAudit(db: Db, entry: AuditEntry): Promise<void> {
  await db.insert(auditLogs).values({
    actorId: entry.actor.id,
    actorEmail: entry.actor.email,
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId ?? null,
    data: entry.data ?? null,
    ip: entry.ip ?? null,
  });
}
