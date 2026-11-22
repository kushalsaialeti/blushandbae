/**
 * Review moderation (/api/admin/reviews, products permission). The admin screen arrives in
 * Phase 7; approving a review here makes it public and updates the product's rating.
 */
import { REVIEW_STATUSES, idSchema, pagingSchema, reviewModerationSchema } from '@bb/shared';
import { Router } from 'express';
import { z } from 'zod';
import { writeAudit } from '../lib/audit';
import { currentAdmin, requireAdmin } from '../lib/auth';
import { parse } from '../lib/http';
import { adminReviews, moderateReview } from '../services/reviews';
import type { RouteContext } from './context';

const listQuery = pagingSchema.extend({ status: z.enum(REVIEW_STATUSES).optional() });

export function adminReviewsRouter(ctx: RouteContext): Router {
  const r = Router();
  r.use(requireAdmin(ctx.env, ctx.db, 'products'));

  r.get('/', async (req, res) => {
    const { status, page, limit } = parse(listQuery, req.query);
    const { items, total } = await adminReviews(ctx.db, status, page, limit);
    res.set('Cache-Control', 'private, no-store');
    res.json({ items, page, limit, total });
  });

  r.patch('/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const patch = parse(reviewModerationSchema, req.body);
    const { before, after } = await moderateReview(ctx.db, id, patch);
    const admin = currentAdmin(req);
    const changed: Record<string, unknown> = {};
    if (before.status !== after.status) changed.status = { from: before.status, to: after.status };
    if (before.reply !== after.reply) changed.reply = after.reply;
    await writeAudit(ctx.db, {
      actor: { id: admin.id, email: admin.email },
      action: 'review.moderate',
      entity: 'review',
      entityId: id,
      data: changed,
      ip: req.ip ?? null,
    });
    res.json({ review: { id: after.id, status: after.status, reply: after.reply } });
  });

  return r;
}
