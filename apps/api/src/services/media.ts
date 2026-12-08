/**
 * Media library helpers: the Cloudinary lookup that vouches for an upload, where each file is
 * used, and swapping one link for another everywhere (replace, focal point).
 *
 * Where a file is used is read from the fields that hold links (product photos and videos,
 * category, collection and gift box images, website content drafts and live revisions) every time
 * it's asked. The shop is small, so this stays fast, and it can never drift out of date the way a
 * separate reference table could.
 */
import {
  CONTENT_LABELS,
  isContentKey,
  mediaBaseUrl,
  type MediaKind,
  type MediaUse,
  type MediaUseArea,
} from '@bb/shared';
import { eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import {
  categories,
  cmsDocuments,
  cmsRevisions,
  collections,
  giftBoxes,
  products,
} from '../db/schema';
import type { Env } from '../env';
import { HttpError } from '../lib/http';

// ---------- Cloudinary lookup ----------

export interface CloudinaryResource {
  url: string;
  format: string | null;
  bytes: number | null;
  width: number | null;
  height: number | null;
}

/** Looks an upload up on Cloudinary (null = no such file). */
export type MediaLookup = (kind: MediaKind, publicId: string) => Promise<CloudinaryResource | null>;

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);

/** Narrows the Admin API's resource answer. */
export function parseCloudinaryResource(body: unknown): CloudinaryResource | null {
  if (typeof body !== 'object' || body === null) return null;
  const r = body as Record<string, unknown>;
  if (typeof r.secure_url !== 'string') return null;
  return {
    url: r.secure_url,
    format: typeof r.format === 'string' ? r.format : null,
    bytes: num(r.bytes),
    width: num(r.width),
    height: num(r.height),
  };
}

/**
 * The real lookup (Cloudinary Admin API, signed with the API key and secret). The browser only
 * names the file; size, format and link come from Cloudinary, so they can't be made up.
 */
export function createCloudinaryLookup(env: Env, fetchImpl: typeof fetch = fetch): MediaLookup {
  return async (kind, publicId) => {
    const cloud = env.CLOUDINARY_CLOUD_NAME;
    const key = env.CLOUDINARY_API_KEY;
    const secret = env.CLOUDINARY_API_SECRET;
    if (!cloud || !key || !secret) {
      throw new HttpError(
        503,
        'media_unconfigured',
        'Uploads need Cloudinary keys (CLOUDINARY_*).',
      );
    }
    const path = publicId.split('/').map(encodeURIComponent).join('/');
    let res: Response;
    try {
      res = await fetchImpl(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/resources/${kind}/upload/${path}`,
        {
          headers: {
            authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString('base64')}`,
            accept: 'application/json',
          },
          signal: AbortSignal.timeout(8000),
        },
      );
    } catch {
      throw new HttpError(502, 'media_unverified', 'We couldn’t reach Cloudinary. Try again.');
    }
    if (res.status === 404) return null;
    if (!res.ok) {
      throw new HttpError(
        502,
        'media_unverified',
        'Cloudinary didn’t confirm the upload. Try again.',
      );
    }
    return parseCloudinaryResource(await res.json());
  };
}

// ---------- reading links out of a Cloudinary URL ----------

/**
 * The public id and folder in a Cloudinary link: …/image/upload/[transformations/][v123/]
 * blushandbae/products/name.jpg → blushandbae/products/name, folder "products".
 */
export function describeCloudinaryUrl(
  url: string,
): { kind: MediaKind; publicId: string; folder: string | null; format: string | null } | null {
  let u: URL;
  try {
    u = new URL(mediaBaseUrl(url));
  } catch {
    return null;
  }
  const m = /^\/[^/]+\/(image|video)\/upload\/(.+)$/.exec(u.pathname);
  if (!m?.[1] || !m[2]) return null;
  const parts = m[2].split('/');
  // Drop transformation segments (w_200,c_fill …) and the version (v1712345678).
  while (
    parts.length > 1 &&
    (/^v\d+$/.test(parts[0] ?? '') || /^[a-z]{1,3}_/.test(parts[0] ?? ''))
  ) {
    parts.shift();
  }
  const last = parts.pop() ?? '';
  const dot = last.lastIndexOf('.');
  const file = dot > 0 ? last.slice(0, dot) : last;
  const format = dot > 0 ? last.slice(dot + 1).toLowerCase() : null;
  const publicId = decodeURIComponent([...parts, file].join('/'));
  const folder = parts[0] === 'blushandbae' ? (parts[1] ?? null) : null;
  return { kind: m[1] as MediaKind, publicId, folder, format };
}

// ---------- where files are used ----------

/** Every link held anywhere (base link → its uses). */
export type MediaUses = Map<string, MediaUse[]>;

/** Every string inside a JSON value. */
function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const v of value) strings(v, out);
  else if (typeof value === 'object' && value !== null) {
    for (const v of Object.values(value)) strings(v, out);
  }
  return out;
}

const looksLikeMedia = (s: string) => s.startsWith('https://res.cloudinary.com/');

export async function collectMediaUses(db: Db): Promise<MediaUses> {
  const uses: MediaUses = new Map();
  const add = (url: string, use: MediaUse) => {
    if (!looksLikeMedia(url)) return;
    const base = mediaBaseUrl(url);
    const list = uses.get(base) ?? [];
    // One entry per place, even if a product shows the same photo twice.
    if (!list.some((u) => u.area === use.area && u.id === use.id)) list.push(use);
    uses.set(base, list);
  };
  const use = (area: MediaUseArea, id: string, label: string, detail: string, href: string) => ({
    area,
    id,
    label,
    detail,
    href,
  });

  const [productRows, categoryRows, collectionRows, boxRows, docs] = await Promise.all([
    db
      .select({
        id: products.id,
        name: products.name,
        status: products.status,
        images: products.images,
        videos: products.videos,
      })
      .from(products),
    db
      .select({ id: categories.id, name: categories.name, image: categories.heroImage })
      .from(categories),
    db
      .select({ id: collections.id, title: collections.title, image: collections.heroImage })
      .from(collections),
    db.select({ id: giftBoxes.id, name: giftBoxes.name, image: giftBoxes.image }).from(giftBoxes),
    db
      .select({ key: cmsDocuments.key, draft: cmsDocuments.draft, live: cmsRevisions.data })
      .from(cmsDocuments)
      .leftJoin(cmsRevisions, eq(cmsRevisions.id, cmsDocuments.publishedRevisionId)),
  ]);

  for (const p of productRows) {
    const detail = p.status === 'active' ? 'live' : p.status;
    for (const url of [...p.images, ...p.videos]) {
      add(url, use('product', p.id, p.name, detail, `/admin/products/${p.id}`));
    }
  }
  for (const c of categoryRows) {
    if (c.image) add(c.image, use('category', c.id, c.name, 'hero image', '/admin/categories'));
  }
  for (const c of collectionRows) {
    if (c.image) add(c.image, use('collection', c.id, c.title, 'hero image', '/admin/collections'));
  }
  for (const b of boxRows) {
    if (b.image) add(b.image, use('gift-box', b.id, b.name, 'box photo', '/admin/gift-boxes'));
  }
  for (const d of docs) {
    if (!isContentKey(d.key)) continue;
    const inDraft = new Set(strings(d.draft).filter(looksLikeMedia).map(mediaBaseUrl));
    const live = new Set(strings(d.live).filter(looksLikeMedia).map(mediaBaseUrl));
    for (const url of new Set([...inDraft, ...live])) {
      const detail =
        inDraft.has(url) && live.has(url)
          ? 'on the shop and in the draft'
          : live.has(url)
            ? 'on the shop (not in the draft)'
            : 'in the draft (not published)';
      add(url, use('content', d.key, CONTENT_LABELS[d.key], detail, `/admin/content/${d.key}`));
    }
  }
  return uses;
}

// ---------- swapping a link everywhere ----------

/** The permission editing each area needs. */
export const AREA_PERMISSION: Readonly<Record<MediaUseArea, 'products' | 'content'>> = {
  product: 'products',
  category: 'products',
  collection: 'products',
  'gift-box': 'products',
  content: 'content',
};

/** Replaces every link to `fromBase` (whatever its focal point) inside a JSON value. */
function swapIn(value: unknown, fromBase: string, to: string): unknown {
  if (typeof value === 'string') return mediaBaseUrl(value) === fromBase ? to : value;
  if (Array.isArray(value)) return value.map((v) => swapIn(v, fromBase, to));
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, swapIn(v, fromBase, to)]));
  }
  return value;
}

export interface SwapCounts {
  catalogue: number;
  contentDrafts: number;
}

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/**
 * Points every field that shows `fromBase` at `to` instead: product photos and videos, category,
 * collection and gift box images straight away, and website content drafts (which then need
 * publishing; published revisions never change). A changed draft gets a new draftRev, so an
 * editor open on it is told to reload rather than overwrite the change.
 */
export async function swapMediaUrl(
  tx: Tx,
  fromBase: string,
  to: string,
  actor: { id: string; email: string },
): Promise<SwapCounts> {
  const counts: SwapCounts = { catalogue: 0, contentDrafts: 0 };
  const sameFile = (col: unknown) =>
    sql`(${col} = ${fromBase} or ${col} like ${`${fromBase.replace(/[\\%_]/g, '\\$&')}#%`})`;
  const swapArray = (list: string[]) => list.map((u) => (mediaBaseUrl(u) === fromBase ? to : u));

  const productRows = await tx
    .select({ id: products.id, images: products.images, videos: products.videos })
    .from(products)
    .where(
      sql`exists (select 1 from unnest(${products.images} || ${products.videos}) as u(link) where ${sameFile(sql`u.link`)})`,
    );
  for (const p of productRows) {
    await tx
      .update(products)
      .set({ images: swapArray(p.images), videos: swapArray(p.videos), updatedAt: new Date() })
      .where(eq(products.id, p.id));
    counts.catalogue += 1;
  }
  const single = await Promise.all([
    tx
      .update(categories)
      .set({ heroImage: to })
      .where(sameFile(categories.heroImage))
      .returning({ id: categories.id }),
    tx
      .update(collections)
      .set({ heroImage: to })
      .where(sameFile(collections.heroImage))
      .returning({ id: collections.id }),
    tx
      .update(giftBoxes)
      .set({ image: to })
      .where(sameFile(giftBoxes.image))
      .returning({ id: giftBoxes.id }),
  ]);
  counts.catalogue += single.reduce((n, rows) => n + rows.length, 0);

  const docs = await tx.select().from(cmsDocuments);
  for (const d of docs) {
    const next = swapIn(d.draft, fromBase, to);
    if (JSON.stringify(next) === JSON.stringify(d.draft)) continue;
    await tx
      .update(cmsDocuments)
      .set({
        draft: next,
        draftRev: d.draftRev + 1,
        draftUpdatedAt: new Date(),
        draftUpdatedBy: actor.id,
        draftUpdatedByEmail: actor.email,
      })
      .where(eq(cmsDocuments.id, d.id));
    counts.contentDrafts += 1;
  }
  return counts;
}
