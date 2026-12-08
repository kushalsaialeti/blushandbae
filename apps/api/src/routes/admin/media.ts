/**
 * The media library (/api/admin/media), for admins who manage products or website content.
 *
 * - POST /sign: signed upload parameters (the browser uploads straight to Cloudinary).
 * - POST /: registers an upload. The API looks the file up on Cloudinary itself, so its link,
 *   size and format can't be made up by the browser.
 * - GET /: search the library. Links already used on the shop (pasted, or from before the library
 *   existed) are added to it first, so it always shows everything in use.
 * - GET /:id, PATCH /:id (name, description, tags, focal point), DELETE /:id (hide; refused while
 *   used), POST /:id/restore, POST /:id/replace (swap every use for another file).
 *
 * Changing a focal point or replacing a file rewrites the link in products, categories,
 * collections and gift boxes at once, and in website content drafts (publish them to show it).
 * That needs the permission for every area the file is used in.
 */
import {
  hasPermission,
  idSchema,
  isMediaFolder,
  MEDIA_FOLDER_LABELS,
  MEDIA_FOLDER_NEEDS,
  mediaQuerySchema,
  mediaRegisterSchema,
  mediaReplaceSchema,
  mediaSignSchema,
  mediaUpdateSchema,
  withFocalPoint,
  type AdminMediaAsset,
  type AdminMediaList,
  type MediaFolder,
  type MediaUse,
} from '@bb/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNotNull,
  isNull,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { Router, type Request } from 'express';
import type { Db } from '../../db/client';
import { mediaAssets } from '../../db/schema';
import { currentAdmin, requireAdmin } from '../../lib/auth';
import { conflict, forbidden, HttpError, notFound, parse } from '../../lib/http';
import { isOwnImageUrl } from '../../lib/media';
import { limiter } from '../../lib/rate-limit';
import {
  AREA_PERMISSION,
  collectMediaUses,
  describeCloudinaryUrl,
  swapMediaUrl,
  type MediaUses,
} from '../../services/media';
import type { RouteContext } from '../context';
import { audit } from './audit-helpers';
import { signMedia } from './catalog';

type AssetRow = typeof mediaAssets.$inferSelect;

export function toAdminAsset(row: AssetRow, uses: MediaUses): AdminMediaAsset {
  const focal =
    row.focalX !== null && row.focalY !== null ? { x: row.focalX, y: row.focalY } : null;
  return {
    id: row.id,
    url: withFocalPoint(row.url, focal),
    publicId: row.publicId,
    kind: row.kind,
    folder: row.folder,
    name: row.name,
    alt: row.alt,
    tags: row.tags,
    focal,
    format: row.format,
    bytes: row.bytes,
    width: row.width,
    height: row.height,
    source: row.source,
    uploadedBy: row.uploadedByEmail,
    createdAt: row.createdAt.toISOString(),
    deletedAt: row.deletedAt?.toISOString() ?? null,
    uses: uses.get(row.url)?.length ?? 0,
  };
}

const lastSegment = (publicId: string) => publicId.split('/').pop() ?? publicId;

/**
 * Adds every shop link in use that the library doesn't know yet (source "found"), and brings back
 * hidden files that are in use again. Only the shop's own Cloudinary links count.
 */
export async function syncFoundMedia(db: Db, uses: MediaUses, cloudName: string | undefined) {
  const links = [...uses.keys()].filter((u) => isOwnImageUrl(u, cloudName));
  if (!links.length) return;
  const rows = links.flatMap((url) => {
    const d = describeCloudinaryUrl(url);
    if (!d) return [];
    const folder: MediaFolder = d.folder && isMediaFolder(d.folder) ? d.folder : 'library';
    return [
      {
        url,
        publicId: d.publicId,
        kind: d.kind,
        folder,
        name: lastSegment(d.publicId),
        format: d.format,
        source: 'found' as const,
      },
    ];
  });
  if (rows.length) await db.insert(mediaAssets).values(rows).onConflictDoNothing();
  await db
    .update(mediaAssets)
    .set({ deletedAt: null, updatedAt: new Date() })
    .where(and(inArray(mediaAssets.url, links), isNotNull(mediaAssets.deletedAt)));
}

export function adminMediaRouter(ctx: RouteContext): Router {
  const { db, env } = ctx;
  const r = Router();
  r.use(requireAdmin(env, db), (req, res, next) => {
    const admin = currentAdmin(req);
    if (!hasPermission(admin, 'products') && !hasPermission(admin, 'content')) {
      next(forbidden('The media library is for admins who manage products or website content.'));
      return;
    }
    res.set('Cache-Control', 'private, no-store');
    next();
  });

  const needFolder = (req: Request, folder: MediaFolder) => {
    const need = MEDIA_FOLDER_NEEDS[folder];
    if (need && !hasPermission(currentAdmin(req), need)) {
      throw forbidden(
        `Uploading to “${MEDIA_FOLDER_LABELS[folder]}” needs the ${need} permission.`,
        'needs_permission',
      );
    }
  };

  /** Rewriting a file's uses needs the permission for every area it's used in. */
  const needAreasOf = (req: Request, list: MediaUse[]) => {
    const admin = currentAdmin(req);
    const missing = [...new Set(list.map((u) => AREA_PERMISSION[u.area]))].filter(
      (p) => !hasPermission(admin, p),
    );
    if (missing.length) {
      throw forbidden(
        `This file is also used where your account can’t make changes (${missing
          .map((p) => (p === 'products' ? 'the catalogue' : 'website content'))
          .join(', ')}). Ask the owner.`,
        'needs_permission',
      );
    }
  };

  const load = async (id: string) => {
    const [row] = await db.select().from(mediaAssets).where(eq(mediaAssets.id, id)).limit(1);
    if (!row) throw notFound('We couldn’t find that file.');
    return row;
  };
  const actorOf = (req: Request) => {
    const a = currentAdmin(req);
    return { id: a.id, email: a.email };
  };

  /** Signed upload parameters; the browser uploads straight to Cloudinary. */
  r.post('/sign', (req, res) => {
    const { folder, kind } = parse(mediaSignSchema, req.body);
    needFolder(req, folder);
    // Videos show on product pages and in video sections of the website.
    if (kind === 'video' && folder !== 'products' && folder !== 'content') {
      throw new HttpError(
        400,
        'validation',
        'Videos can be added to products and website content only.',
      );
    }
    res.json(signMedia(ctx, folder, kind));
  });

  r.post('/', limiter(ctx.rateLimits.media, { store: { db, name: 'media' } }), async (req, res) => {
    const input = parse(mediaRegisterSchema, req.body);
    const folder = input.publicId.split('/')[1] ?? '';
    if (!isMediaFolder(folder)) {
      throw new HttpError(400, 'validation', 'That isn’t one of the shop’s uploads.');
    }
    needFolder(req, folder);
    const found = await ctx.mediaLookup(input.kind, input.publicId);
    if (!found) {
      throw new HttpError(400, 'not_uploaded', 'We couldn’t find that upload on Cloudinary.');
    }
    if (!isOwnImageUrl(found.url, env.CLOUDINARY_CLOUD_NAME)) {
      throw new HttpError(400, 'validation', 'That file isn’t on the shop’s Cloudinary account.');
    }
    const admin = currentAdmin(req);
    const facts = {
      format: found.format,
      bytes: found.bytes,
      width: found.width,
      height: found.height,
    };
    const [row] = await db
      .insert(mediaAssets)
      .values({
        url: found.url,
        publicId: input.publicId,
        kind: input.kind,
        folder,
        name: (input.name || lastSegment(input.publicId)).slice(0, 200),
        source: 'upload',
        uploadedBy: admin.id,
        uploadedByEmail: admin.email,
        ...facts,
      })
      // The same file again (a retried request): refresh what Cloudinary says, keep the rest.
      .onConflictDoUpdate({
        target: mediaAssets.url,
        set: { ...facts, deletedAt: null, updatedAt: new Date() },
      })
      .returning();
    if (!row) throw new Error('media insert returned nothing');
    await audit(ctx, req, 'media.upload', 'media', row.id, { folder, kind: input.kind });
    res.status(201).json({ asset: toAdminAsset(row, await collectMediaUses(db)) });
  });

  r.get('/', async (req, res) => {
    const q = parse(mediaQuerySchema, req.query);
    const uses = await collectMediaUses(db);
    await syncFoundMedia(db, uses, env.CLOUDINARY_CLOUD_NAME);
    const used = [...uses.keys()];
    const where: SQL[] = [
      q.deleted ? isNotNull(mediaAssets.deletedAt) : isNull(mediaAssets.deletedAt),
      ...(q.folder ? [eq(mediaAssets.folder, q.folder)] : []),
      ...(q.kind ? [eq(mediaAssets.kind, q.kind)] : []),
      ...(q.tag ? [sql`${q.tag} = any(${mediaAssets.tags})`] : []),
      ...(q.usage === 'used'
        ? [used.length ? inArray(mediaAssets.url, used) : sql`false`]
        : q.usage === 'unused' && used.length
          ? [notInArray(mediaAssets.url, used)]
          : []),
    ];
    if (q.q) {
      const like = `%${q.q.replace(/[\\%_]/g, '\\$&')}%`;
      const match = or(
        ilike(mediaAssets.name, like),
        ilike(mediaAssets.alt, like),
        ilike(mediaAssets.publicId, like),
        sql`exists (select 1 from unnest(${mediaAssets.tags}) t where t ilike ${like})`,
      );
      if (match) where.push(match);
    }
    const condition = and(...where);
    const [rows, [total], tagRows] = await Promise.all([
      db
        .select()
        .from(mediaAssets)
        .where(condition)
        .orderBy(desc(mediaAssets.createdAt), asc(mediaAssets.id))
        .limit(q.limit)
        .offset((q.page - 1) * q.limit),
      db.select({ n: count() }).from(mediaAssets).where(condition),
      db
        .selectDistinct({ tag: sql<string>`unnest(${mediaAssets.tags})` })
        .from(mediaAssets)
        .where(isNull(mediaAssets.deletedAt)),
    ]);
    const body: AdminMediaList = {
      items: rows.map((row) => toAdminAsset(row, uses)),
      page: q.page,
      limit: q.limit,
      total: total?.n ?? 0,
      tags: tagRows.map((t) => t.tag).sort(),
    };
    res.json(body);
  });

  r.get('/:id', async (req, res) => {
    const row = await load(parse(idSchema, req.params.id));
    const uses = await collectMediaUses(db);
    res.json({ asset: toAdminAsset(row, uses), uses: uses.get(row.url) ?? [] });
  });

  r.patch('/:id', async (req, res) => {
    const row = await load(parse(idSchema, req.params.id));
    const input = parse(mediaUpdateSchema, req.body);
    const uses = await collectMediaUses(db);
    const list = uses.get(row.url) ?? [];
    const focalChanged =
      input.focal !== undefined &&
      ((input.focal?.x ?? null) !== row.focalX || (input.focal?.y ?? null) !== row.focalY);
    if (focalChanged && row.kind !== 'image') {
      throw new HttpError(400, 'validation', 'Only photos have a focal point.');
    }
    if (focalChanged) needAreasOf(req, list);

    const swapped = await db.transaction(async (tx) => {
      await tx
        .update(mediaAssets)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.alt !== undefined ? { alt: input.alt } : {}),
          ...(input.tags !== undefined ? { tags: input.tags } : {}),
          ...(input.focal !== undefined
            ? { focalX: input.focal?.x ?? null, focalY: input.focal?.y ?? null }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(mediaAssets.id, row.id));
      return focalChanged && list.length
        ? swapMediaUrl(tx, row.url, withFocalPoint(row.url, input.focal ?? null), actorOf(req))
        : null;
    });
    await audit(ctx, req, 'media.update', 'media', row.id, {
      fields: Object.keys(input),
      ...(swapped ? { updated: swapped } : {}),
    });
    const fresh = await load(row.id);
    res.json({ asset: toAdminAsset(fresh, uses), uses: list, updated: swapped });
  });

  /** Hides a file. Refused while anything uses it; the file stays on Cloudinary. */
  r.delete('/:id', async (req, res) => {
    const row = await load(parse(idSchema, req.params.id));
    const list = (await collectMediaUses(db)).get(row.url) ?? [];
    if (list.length) {
      const names = list.slice(0, 3).map((u) => u.label);
      throw conflict(
        `It’s still used in ${names.join(', ')}${list.length > 3 ? ` and ${String(list.length - 3)} more` : ''}. Remove it there first, or replace it.`,
        'in_use',
      );
    }
    await db
      .update(mediaAssets)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(eq(mediaAssets.id, row.id));
    await audit(ctx, req, 'media.delete', 'media', row.id, null);
    res.json({ ok: true });
  });

  r.post('/:id/restore', async (req, res) => {
    const row = await load(parse(idSchema, req.params.id));
    await db
      .update(mediaAssets)
      .set({ deletedAt: null, updatedAt: new Date() })
      .where(eq(mediaAssets.id, row.id));
    await audit(ctx, req, 'media.restore', 'media', row.id, null);
    const fresh = await load(row.id);
    res.json({ asset: toAdminAsset(fresh, await collectMediaUses(db)) });
  });

  /** Points every use of this file at another one, then hides this one. */
  r.post('/:id/replace', async (req, res) => {
    const old = await load(parse(idSchema, req.params.id));
    const { withId } = parse(mediaReplaceSchema, req.body);
    if (withId === old.id) throw new HttpError(400, 'validation', 'Pick a different file.');
    const next = await load(withId);
    if (next.deletedAt) throw new HttpError(400, 'validation', 'That file has been deleted.');
    if (next.kind !== old.kind) {
      throw new HttpError(
        400,
        'validation',
        'Replace a photo with a photo, or a video with a video.',
      );
    }
    const uses = await collectMediaUses(db);
    needAreasOf(req, uses.get(old.url) ?? []);
    const focal =
      next.focalX !== null && next.focalY !== null ? { x: next.focalX, y: next.focalY } : null;
    const updated = await db.transaction(async (tx) => {
      const counts = await swapMediaUrl(tx, old.url, withFocalPoint(next.url, focal), actorOf(req));
      await tx
        .update(mediaAssets)
        .set({ replacedById: next.id, deletedAt: new Date(), updatedAt: new Date() })
        .where(eq(mediaAssets.id, old.id));
      return counts;
    });
    await audit(ctx, req, 'media.replace', 'media', old.id, { with: next.id, updated });
    const after = await collectMediaUses(db);
    res.json({ asset: toAdminAsset(next, after), updated });
  });

  return r;
}
