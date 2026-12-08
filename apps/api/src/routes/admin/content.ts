/**
 * Website content (content permission): read every block's draft and live version, save a
 * draft, discard it, list a block's published revisions, read one, and copy one back into the
 * draft. Ask for a review (anyone), or withdraw it. Publishing, scheduling a publish, cancelling
 * one and sending a draft back with changes need content.publish. Drafts never reach the public
 * API; every write is audited, and a publish refreshes the storefront (status kept per block,
 * POST /refresh-storefront retries).
 */
import {
  CONTENT_KEYS,
  CONTENT_LABELS,
  CONTENT_SCHEMAS,
  contentDiff,
  contentDraftRevSchema,
  contentDraftSchema,
  contentPublishSchema,
  contentRequestChangesSchema,
  contentScheduleSchema,
  contentSubmitSchema,
  endedCountdowns,
  hasPermission,
  isContentKey,
  sameContent,
  type ContentKey,
  type ContentPreflight,
  type PreflightCheck,
} from '@bb/shared';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { currentAdmin, requireAdmin } from '../../lib/auth';
import { forbidden, notFound, parse } from '../../lib/http';
import { foreignCloudinaryUrl, foreignImageError } from '../../lib/media';
import type { RouteContext } from '../context';
import { audit } from './audit-helpers';

function keyOf(raw: string | undefined): ContentKey {
  if (!raw || !isContentKey(raw)) throw notFound('There’s no content block with that name.');
  return raw;
}

const revisionNumber = z.coerce.number().int().min(1).max(1_000_000);
const scheduleId = z.uuid({ message: 'There’s no scheduled publish with that id.' });

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  });

/** The top-level parts of a block that changed, for the audit log (not the whole text). */
export function changedParts(before: unknown, after: unknown): string[] {
  if (
    typeof before !== 'object' ||
    before === null ||
    typeof after !== 'object' ||
    after === null
  ) {
    return [];
  }
  const a = before as Record<string, unknown>;
  const b = after as Record<string, unknown>;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
    (k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]),
  );
}

export function adminContentRouter(ctx: RouteContext): Router {
  const r = Router();
  r.use(requireAdmin(ctx.env, ctx.db, 'content'), (_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });

  const actorOf = (req: Request) => {
    const admin = currentAdmin(req);
    return { id: admin.id, email: admin.email };
  };
  const noForeignImages = (key: ContentKey, value: unknown) => {
    if (foreignCloudinaryUrl(value, ctx.env.CLOUDINARY_CLOUD_NAME)) throw foreignImageError(key);
  };

  const needsPublish = (req: Request, what: string) => {
    if (!hasPermission(currentAdmin(req), 'content.publish')) {
      throw forbidden(
        `Your account can save drafts but not ${what}. Ask the owner, or someone who can publish.`,
        'needs_permission',
      );
    }
  };

  r.get('/', async (_req, res) => {
    res.json({ blocks: await ctx.content.getAdmin(), keys: CONTENT_KEYS, labels: CONTENT_LABELS });
  });

  r.put('/:key/draft', async (req, res) => {
    const key = keyOf(req.params.key);
    const input = parse(contentDraftSchema, req.body);
    noForeignImages(key, input.data);
    const before = (await ctx.content.getBlock(key)).draft;
    const block = await ctx.content.saveDraft(key, input.data, input.draftRev, actorOf(req));
    await audit(ctx, req, 'content.draft', 'content', key, {
      changed: changedParts(before, block.draft),
    });
    res.json({ block });
  });

  r.post('/:key/publish', async (req, res) => {
    const key = keyOf(req.params.key);
    needsPublish(req, 'publish them');
    const input = parse(contentPublishSchema, req.body);
    const result = await ctx.content.publish(key, input, actorOf(req));
    if (!result.replayed) {
      await audit(ctx, req, 'content.publish', 'content', key, {
        revision: result.revision,
        summary: input.summary,
        changed: changedParts(result.before, result.block.live),
      });
    }
    res.json({ block: result.block, revision: result.revision, replayed: result.replayed });
  });

  /** The checklist before publishing (or scheduling) the saved draft, with what would change. */
  r.get('/:key/preflight', async (req, res) => {
    const key = keyOf(req.params.key);
    const block = await ctx.content.getBlock(key);
    const checked = CONTENT_SCHEMAS[key].safeParse(block.draft);
    const problems = checked.success ? 0 : checked.error.issues.length;
    const foreign = foreignCloudinaryUrl(block.draft, ctx.env.CLOUDINARY_CLOUD_NAME);
    const changed = !block.published || !sameContent(block.draft, block.live);
    const pending = block.schedules.filter((s) => s.status === 'pending');
    const ended = endedCountdowns(block.draft, ctx.now());
    const checks: PreflightCheck[] = [
      {
        id: 'valid',
        level: 'error',
        ok: problems === 0,
        label: 'Every field fits the form',
        ...(problems
          ? {
              detail: `${String(problems)} field${problems === 1 ? '' : 's'} to fix: open the editor and save.`,
            }
          : {}),
      },
      {
        id: 'changes',
        level: 'error',
        ok: changed,
        label: 'There’s something new to publish',
        ...(changed ? {} : { detail: 'The shop already shows this draft.' }),
      },
      {
        id: 'images',
        level: 'error',
        ok: foreign === null,
        label: 'Every photo and video is from the shop’s own library',
        ...(foreign ? { detail: 'One link points at another Cloudinary account.' } : {}),
      },
    ];
    if (ended.length) {
      checks.push({
        id: 'countdowns',
        level: 'warning',
        ok: false,
        label: 'Countdowns that have ended stay hidden',
        detail: ended.join(', '),
      });
    }
    if (pending.length) {
      const next = pending[0];
      checks.push({
        id: 'scheduled',
        level: 'warning',
        ok: false,
        label: `${String(pending.length)} scheduled publish${pending.length === 1 ? '' : 'es'} still waiting`,
        detail: next
          ? `At ${when(next.runAt)} the scheduled version replaces what you publish now.`
          : '',
      });
    }
    if (block.review?.state === 'in_review') {
      checks.push({
        id: 'review',
        level: 'info',
        ok: true,
        label: `${block.review.by ?? 'Someone'} asked for a review`,
        ...(block.review.note ? { detail: block.review.note } : {}),
      });
    }
    const preflight: ContentPreflight = {
      key,
      draftRev: block.draftRev,
      ready: checks.every((c) => c.ok || c.level !== 'error'),
      checks,
      changes: contentDiff(block.live, block.draft),
    };
    res.json(preflight);
  });

  /** Anyone with content: ask someone who can publish to look at the saved draft. */
  r.post('/:key/submit', async (req, res) => {
    const key = keyOf(req.params.key);
    const input = parse(contentSubmitSchema, req.body);
    const block = await ctx.content.submit(key, input.draftRev, input.note, actorOf(req));
    await audit(
      ctx,
      req,
      'content.submit',
      'content',
      key,
      input.note ? { note: input.note } : null,
    );
    res.json({ block });
  });

  r.post('/:key/withdraw', async (req, res) => {
    const key = keyOf(req.params.key);
    const block = await ctx.content.withdraw(key);
    await audit(ctx, req, 'content.withdraw', 'content', key, null);
    res.json({ block });
  });

  r.post('/:key/request-changes', async (req, res) => {
    const key = keyOf(req.params.key);
    needsPublish(req, 'review them');
    const input = parse(contentRequestChangesSchema, req.body);
    const block = await ctx.content.requestChanges(key, input.draftRev, input.note, actorOf(req));
    await audit(ctx, req, 'content.request_changes', 'content', key, { note: input.note });
    res.json({ block });
  });

  /** Copies the saved draft into a publish at runAt. */
  r.post('/:key/schedule', async (req, res) => {
    const key = keyOf(req.params.key);
    needsPublish(req, 'schedule them');
    const input = parse(contentScheduleSchema, req.body);
    noForeignImages(key, (await ctx.content.getBlock(key)).draft);
    const result = await ctx.content.schedule(key, input, actorOf(req));
    if (!result.replayed) {
      await audit(ctx, req, 'content.schedule', 'content', key, {
        runAt: result.schedule.runAt,
        schedule: result.schedule.id,
        ...(input.summary ? { summary: input.summary } : {}),
      });
    }
    res.status(result.replayed ? 200 : 201).json(result);
  });

  r.delete('/schedules/:id', async (req, res) => {
    needsPublish(req, 'cancel scheduled publishes');
    const id = parse(scheduleId, req.params.id);
    const key = await ctx.content.cancelSchedule(id, actorOf(req));
    await audit(ctx, req, 'content.schedule_cancel', 'content', key, { schedule: id });
    res.json({ block: await ctx.content.getBlock(key) });
  });

  /** Asks the storefront again to drop its cached content (after a refresh that failed). */
  r.post('/refresh-storefront', async (_req, res) => {
    await ctx.content.retryRefresh();
    res.json({ blocks: await ctx.content.getAdmin() });
  });

  r.post('/:key/discard', async (req, res) => {
    const key = keyOf(req.params.key);
    const { draftRev } = parse(contentDraftRevSchema, req.body);
    const block = await ctx.content.discard(key, draftRev, actorOf(req));
    await audit(ctx, req, 'content.discard', 'content', key, null);
    res.json({ block });
  });

  r.get('/:key/revisions', async (req, res) => {
    const key = keyOf(req.params.key);
    res.json({ revisions: await ctx.content.revisions(key) });
  });

  r.get('/:key/revisions/:number', async (req, res) => {
    const key = keyOf(req.params.key);
    const found = await ctx.content.revision(key, parse(revisionNumber, req.params.number));
    if (!found) throw notFound('There’s no revision with that number.');
    res.json(found);
  });

  /** Copies a published revision into the draft; publish to put it live again. */
  r.post('/:key/revisions/:number/restore', async (req, res) => {
    const key = keyOf(req.params.key);
    const number = parse(revisionNumber, req.params.number);
    const { draftRev } = parse(contentDraftRevSchema, req.body);
    const found = await ctx.content.revision(key, number);
    if (!found) throw notFound('There’s no revision with that number.');
    noForeignImages(key, found.data);
    const block = await ctx.content.restore(key, number, draftRev, actorOf(req));
    if (!block) throw notFound('There’s no revision with that number.');
    await audit(ctx, req, 'content.restore', 'content', key, { revision: number });
    res.json({ block });
  });

  return r;
}
