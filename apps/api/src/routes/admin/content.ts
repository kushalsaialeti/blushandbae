/**
 * Website content (content permission): read every block, save one, list its versions and put
 * an older version back. Saves are audited and the storefront picks them up straight away.
 */
import { CONTENT_KEYS, CONTENT_LABELS, idSchema, isContentKey, type ContentKey } from '@bb/shared';
import { Router } from 'express';
import { currentAdmin, requireAdmin } from '../../lib/auth';
import { notFound, parse } from '../../lib/http';
import { foreignCloudinaryUrl, foreignImageError } from '../../lib/media';
import type { RouteContext } from '../context';
import { audit } from './audit-helpers';
import { signMedia } from './catalog';

function keyOf(raw: string | undefined): ContentKey {
  if (!raw || !isContentKey(raw)) throw notFound('There’s no content block with that name.');
  return raw;
}

/** The top-level parts of a block that changed, for the audit log (not the whole text). */
function changedParts(before: unknown, after: unknown): string[] {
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

  r.get('/', async (_req, res) => {
    const { content, meta } = await ctx.content.getAllWithMeta();
    res.json({ content, meta, keys: CONTENT_KEYS, labels: CONTENT_LABELS });
  });

  r.put('/:key', async (req, res) => {
    const key = keyOf(req.params.key);
    const admin = currentAdmin(req);
    if (foreignCloudinaryUrl(req.body, ctx.env.CLOUDINARY_CLOUD_NAME)) {
      throw foreignImageError(key);
    }
    const before = (await ctx.content.getAll())[key];
    const saved = await ctx.content.save(key, req.body, { id: admin.id, email: admin.email });
    await audit(ctx, req, 'content.update', 'content', key, {
      changed: changedParts(before, saved),
    });
    res.json({ content: saved });
  });

  r.get('/:key/versions', async (req, res) => {
    const key = keyOf(req.params.key);
    res.json({ versions: await ctx.content.versions(key) });
  });

  r.post('/:key/versions/:id/restore', async (req, res) => {
    const key = keyOf(req.params.key);
    const id = parse(idSchema, req.params.id);
    const admin = currentAdmin(req);
    const restored = await ctx.content.restore(key, id, { id: admin.id, email: admin.email });
    if (!restored) throw notFound('That version is no longer kept.');
    await audit(ctx, req, 'content.restore', 'content', key, { version: id });
    res.json({ content: restored });
  });

  /** Image uploads for content editors (who may not have the products permission). */
  r.post('/media/sign', (_req, res) => {
    res.json(signMedia(ctx, 'content'));
  });

  return r;
}
