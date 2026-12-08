/**
 * The scheduled-publish sweep: runs every due schedule (services/content.ts), retries storefront
 * refreshes that failed, and records what happened in the audit log. Called every minute by the
 * server and by the cron wake-up (POST /api/internal/run-schedules).
 */
import type { Logger } from 'pino';
import type { Db } from '../db/client';
import { writeAudit } from '../lib/audit';
import type { ContentService, SweepResult } from './content';

/** Shown as the actor when the admin who scheduled a publish is unknown. */
const SCHEDULER = 'scheduled publish';

export async function sweepContent(
  content: ContentService,
  db: Db,
  logger: Logger,
): Promise<SweepResult> {
  const result = await content.runDue();
  for (const p of result.published) {
    await writeAudit(db, {
      actor: { id: null, email: p.by ?? SCHEDULER },
      action: 'content.schedule_run',
      entity: 'content',
      entityId: p.key,
      data: { revision: p.revision, schedule: p.scheduleId },
    });
  }
  for (const f of result.failed.filter((x) => x.final)) {
    await writeAudit(db, {
      actor: { id: null, email: SCHEDULER },
      action: 'content.schedule_failed',
      entity: 'content',
      entityId: f.key,
      data: { schedule: f.scheduleId, note: f.note },
    });
  }
  if (result.published.length || result.failed.length || result.skipped.length) {
    logger.info(
      {
        published: result.published.map((p) => `${p.key}#${String(p.revision)}`),
        skipped: result.skipped.length,
        failed: result.failed.length,
      },
      'scheduled content sweep',
    );
  }
  return result;
}
