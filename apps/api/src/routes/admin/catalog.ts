/**
 * Admin catalogue (products permission): products with variants, categories, collections, gift
 * box sizes and ribbons, and signed Cloudinary uploads. Making a product live needs
 * products.publish; archiving, un-archiving or deleting one needs products.archive. Products that were ever ordered are archived,
 * never deleted (orders reference their variants); removed variants are deactivated for the same
 * reason. A product nobody has ordered can be deleted for good.
 */
import { createHash } from 'node:crypto';
import {
  ADMIN_PRODUCT_SORTS,
  bulkActionSchema,
  categoryOrderSchema,
  collectionRulesSchema,
  inWindow,
  LOW_STOCK_THRESHOLD,
  PERMISSION_LABELS,
  productImportSchema,
  productQuickEditSchema,
  PRODUCT_RELATION_KINDS,
  STOCK_FILTERS,
  PRODUCT_ATTENTION,
  PRODUCT_STATUSES,
  categoryFormSchema,
  collectionFormSchema,
  giftBoxFormSchema,
  giftWrapFormSchema,
  idSchema,
  pagingSchema,
  hasPermission,
  productFormSchema,
  productStatusPermissions,
  type AdminCategory,
  type AdminCollection,
  type AdminProduct,
  type AdminProductRow,
  type CollectionRules,
  type MediaKind,
  type MediaSignature,
  type Permission,
  type ProductAttention,
  type ProductForm,
  type ProductStatus,
  collectionLandingSchema,
  readLanding,
} from '@bb/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  min,
  notInArray,
  or,
  sql,
  sum,
  type SQL,
} from 'drizzle-orm';
import { Router, type Request } from 'express';
import { z } from 'zod';
import type { Db } from '../../db/client';
import {
  bundles,
  categories,
  collectionProducts,
  collections,
  giftBoxes,
  giftWraps,
  orderItems,
  productRelations,
  products,
  variants,
} from '../../db/schema';
import { searchTextFor } from '../../db/seed-db';
import { currentAdmin, requireAdmin } from '../../lib/auth';
import { conflict, forbidden, HttpError, notFound, parse } from '../../lib/http';
import {
  ALLOWED_UPLOAD_FORMATS,
  foreignCloudinaryUrl,
  foreignImageError,
  isOwnImageUrl,
  isOwnVideoUrl,
} from '../../lib/media';
import {
  activeStockOf,
  collectionRuleCondition,
  completenessFor,
  duplicateProduct,
  exportProductsCsv,
  importProductsCsv,
  inCategoryTree,
  incompleteCondition,
  runBulk,
  stockCondition,
} from '../../services/catalog-admin';
import type { RouteContext } from '../context';
import { audit, changes, isUniqueViolation } from './audit-helpers';

const productsQuery = pagingSchema.extend({
  q: z.string().trim().max(80).optional(),
  status: z.enum(PRODUCT_STATUSES).optional(),
  attention: z.enum(PRODUCT_ATTENTION).optional(),
  categoryId: idSchema.optional(),
  tag: z.string().trim().toLowerCase().max(40).optional(),
  stock: z.enum(STOCK_FILTERS).optional(),
  completeness: z.enum(['complete', 'incomplete']).optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  sort: z.enum(ADMIN_PRODUCT_SORTS).default('name'),
});

const minActivePrice = sql`coalesce((select min(v.price) from ${variants} v where v.product_id = ${products.id} and v.is_active), 0)`;

const PRODUCT_ORDER: Record<(typeof ADMIN_PRODUCT_SORTS)[number], SQL[]> = {
  name: [asc(products.name)],
  updated: [desc(products.updatedAt)],
  newest: [desc(products.createdAt)],
  price_asc: [asc(minActivePrice), asc(products.name)],
  price_desc: [desc(minActivePrice), asc(products.name)],
  stock: [asc(activeStockOf), asc(products.name)],
};

/** Total stock of a product's active variants (0 when it has none). */
const activeStock = sql`coalesce((select sum(v.stock) from ${variants} v where v.product_id = ${products.id} and v.is_active), 0)`;

/** The products a dashboard warning counts (and the product list filters to). */
export function attentionCondition(a: ProductAttention): SQL {
  switch (a) {
    case 'out-of-stock':
      return sql`${products.status} = 'active' and ${activeStock} = 0`;
    case 'low-stock':
      return sql`${products.status} = 'active' and ${activeStock} > 0 and exists (select 1 from ${variants} v where v.product_id = ${products.id} and v.is_active and v.stock <= ${LOW_STOCK_THRESHOLD})`;
    case 'no-photos':
      return sql`${products.status} <> 'archived' and cardinality(${products.images}) = 0`;
    case 'no-description':
      return sql`${products.status} <> 'archived' and btrim(${products.description}) = ''`;
  }
}

/** Refuses a status change the signed-in admin isn't allowed to make. */
function checkStatusChange(req: Request, from: ProductStatus | null, to: ProductStatus): void {
  const admin = currentAdmin(req);
  const missing = productStatusPermissions(from, to).find(
    (p: Permission) => !hasPermission(admin, p),
  );
  if (missing) {
    throw forbidden(
      `Your account can’t do this: it needs “${PERMISSION_LABELS[missing]}”. Save it as a draft, or ask the owner.`,
      'needs_permission',
    );
  }
}

function requirePermission(req: Request, permission: Permission): void {
  if (!hasPermission(currentAdmin(req), permission)) {
    throw forbidden(
      `Your account can’t do this: it needs “${PERMISSION_LABELS[permission]}”. Ask the owner.`,
      'needs_permission',
    );
  }
}

const PRODUCT_KEYS = [
  'name',
  'slug',
  'description',
  'details',
  'categoryId',
  'tags',
  'images',
  'videos',
  'status',
  'isNew',
  'isFeatured',
  'isBoxEligible',
  'giftItemCategory',
  'personalisation',
  'seoTitle',
  'seoDescription',
  'bundle',
  'shortDescription',
  'brand',
  'specs',
  'relations',
] as const;

async function productView(db: Db, id: string): Promise<AdminProduct> {
  const [p] = await db.select().from(products).where(eq(products.id, id)).limit(1);
  if (!p) throw notFound('We couldn’t find that product.');
  const vs = await db
    .select()
    .from(variants)
    .where(eq(variants.productId, id))
    .orderBy(desc(variants.isActive), asc(variants.sort), asc(variants.price));
  const [bundle] = await db
    .select({ occasions: bundles.occasions, inside: bundles.inside })
    .from(bundles)
    .where(eq(bundles.productId, id))
    .limit(1);
  const rel = await db
    .select()
    .from(productRelations)
    .where(eq(productRelations.productId, id))
    .orderBy(asc(productRelations.sort));
  const completeness = (await completenessFor(db, [p])).get(p.id) ?? { score: 0, missing: [] };
  const relNames = rel.length
    ? await db
        .select({ id: products.id, name: products.name })
        .from(products)
        .where(
          inArray(
            products.id,
            rel.map((r) => r.relatedId),
          ),
        )
    : [];
  return {
    shortDescription: p.shortDescription,
    brand: p.brand,
    specs: p.specs,
    relations: {
      related: rel.filter((r) => r.kind === 'related').map((r) => r.relatedId),
      complete_set: rel.filter((r) => r.kind === 'complete_set').map((r) => r.relatedId),
    },
    relationNames: Object.fromEntries(relNames.map((r) => [r.id, r.name])),
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    completeness,
    id: p.id,
    name: p.name,
    slug: p.slug,
    description: p.description,
    details: p.details,
    categoryId: p.categoryId,
    tags: p.tags,
    images: p.images,
    videos: p.videos,
    status: p.status,
    isNew: p.isNew,
    isFeatured: p.isFeatured,
    isBoxEligible: p.isBoxEligible,
    giftItemCategory: p.giftItemCategory,
    personalisation: p.personalisation ?? null,
    seoTitle: p.seoTitle,
    seoDescription: p.seoDescription,
    bundle: bundle ?? null,
    variants: vs.map((v) => ({
      id: v.id,
      name: v.name,
      sku: v.sku,
      price: v.price,
      mrp: v.mrp,
      stock: v.stock,
      swatchHex: v.swatchHex,
      imageIndex: v.imageIndex,
      isActive: v.isActive,
      sort: v.sort,
    })),
  };
}

function slugOrSkuTaken(err: unknown): HttpError | null {
  if (!isUniqueViolation(err)) return null;
  const text = JSON.stringify(err, Object.getOwnPropertyNames(err));
  if (text.includes('variants_sku_unique')) {
    return conflict('Another product already uses one of these SKUs.', 'sku_taken');
  }
  return conflict('Another item already uses this slug. Pick a different one.', 'slug_taken');
}

/**
 * Store images must be on the shop's own Cloudinary account (the storefront optimises only that
 * host, and another account's pictures are someone else's to change).
 */
function cloudinaryOnly(
  urls: readonly (string | null)[],
  field: string,
  cloudName: string | undefined,
): void {
  for (const url of urls) {
    if (url !== null && !isOwnImageUrl(url, cloudName)) throw foreignImageError(field);
  }
}

async function saveProduct(
  db: Db,
  input: ProductForm,
  id: string | null,
  cloudName: string | undefined,
): Promise<string> {
  cloudinaryOnly(input.images, 'images', cloudName);
  for (const url of input.videos) {
    if (!isOwnVideoUrl(url, cloudName)) {
      throw new HttpError(
        400,
        'validation',
        'Videos must be uploaded to the shop’s Cloudinary account.',
        {
          videos: ['Videos must be uploaded to the shop’s Cloudinary account.'],
        },
      );
    }
  }
  const [cat] = await db
    .select({ name: categories.name })
    .from(categories)
    .where(eq(categories.id, input.categoryId))
    .limit(1);
  if (!cat)
    throw new HttpError(400, 'validation', 'Pick a category.', {
      categoryId: ['Pick a category.'],
    });
  const fields = {
    name: input.name,
    slug: input.slug,
    description: input.description,
    details: input.details,
    categoryId: input.categoryId,
    tags: input.tags,
    images: input.images,
    videos: input.videos,
    status: input.status,
    isNew: input.isNew,
    isFeatured: input.isFeatured,
    isBoxEligible: input.isBoxEligible,
    giftItemCategory: input.isBoxEligible ? input.giftItemCategory : null,
    personalisation: input.personalisation,
    seoTitle: input.seoTitle,
    seoDescription: input.seoDescription,
    shortDescription: input.shortDescription,
    brand: input.brand,
    specs: input.specs,
    updatedAt: new Date(),
    searchText: searchTextFor(input.name, input.tags, cat.name),
  };
  // Hand-picked products must exist, and a product can't recommend itself.
  const picked = [...new Set([...input.relations.related, ...input.relations.complete_set])];
  if (picked.includes(id ?? '')) {
    throw new HttpError(400, 'validation', 'A product can’t be picked for its own page.', {
      relations: ['A product can’t be picked for its own page.'],
    });
  }
  if (picked.length) {
    const found = await db
      .select({ id: products.id })
      .from(products)
      .where(inArray(products.id, picked));
    if (found.length !== picked.length) {
      throw new HttpError(400, 'validation', 'One of the picked products no longer exists.', {
        relations: ['One of the picked products no longer exists.'],
      });
    }
  }
  try {
    return await db.transaction(async (tx) => {
      let productId = id;
      if (productId) {
        const done = await tx
          .update(products)
          .set(fields)
          .where(eq(products.id, productId))
          .returning({ id: products.id });
        if (done.length === 0) throw notFound('We couldn’t find that product.');
      } else {
        const [row] = await tx.insert(products).values(fields).returning({ id: products.id });
        if (!row) throw new Error('product insert returned nothing');
        productId = row.id;
      }
      const keep: string[] = [];
      for (const [i, v] of input.variants.entries()) {
        const values = {
          name: v.name,
          sku: v.sku,
          price: v.price,
          mrp: v.mrp,
          stock: v.stock,
          swatchHex: v.swatchHex,
          imageIndex: v.imageIndex,
          isActive: v.isActive,
          sort: v.sort || i,
        };
        if (v.id) {
          const done = await tx
            .update(variants)
            .set(values)
            .where(and(eq(variants.id, v.id), eq(variants.productId, productId)))
            .returning({ id: variants.id });
          if (done.length === 0)
            throw new HttpError(400, 'validation', 'A variant doesn’t belong to this product.');
          keep.push(v.id);
        } else {
          const [row] = await tx
            .insert(variants)
            .values({ ...values, productId })
            .returning({ id: variants.id });
          if (row) keep.push(row.id);
        }
      }
      // Ready-bundle details live beside the product.
      if (input.bundle) {
        await tx
          .insert(bundles)
          .values({ productId, occasions: input.bundle.occasions, inside: input.bundle.inside })
          .onConflictDoUpdate({
            target: bundles.productId,
            set: { occasions: input.bundle.occasions, inside: input.bundle.inside },
          });
      } else {
        await tx.delete(bundles).where(eq(bundles.productId, productId));
      }
      await tx.delete(productRelations).where(eq(productRelations.productId, productId));
      const relRows = PRODUCT_RELATION_KINDS.flatMap((kind) =>
        [...new Set(input.relations[kind])].map((relatedId, sort) => ({
          productId,
          relatedId,
          kind,
          sort,
        })),
      );
      if (relRows.length) await tx.insert(productRelations).values(relRows);
      // Variants left out are switched off, not deleted (orders point at them).
      await tx
        .update(variants)
        .set({ isActive: false })
        .where(and(eq(variants.productId, productId), notInArray(variants.id, keep)));
      return productId;
    });
  } catch (err: unknown) {
    throw slugOrSkuTaken(err) ?? err;
  }
}

/** Cloudinary's signature: SHA-1 of the sorted params plus the API secret. */
export function cloudinarySignature(
  params: Record<string, string | number>,
  secret: string,
): string {
  const base = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return createHash('sha1')
    .update(base + secret)
    .digest('hex');
}

/** Signed Cloudinary upload parameters for a folder (products, content, …) and kind. */
export function signMedia(
  ctx: RouteContext,
  folder: string,
  kind: MediaKind = 'image',
): MediaSignature {
  const { env } = ctx;
  const cloudName = env.CLOUDINARY_CLOUD_NAME;
  const apiKey = env.CLOUDINARY_API_KEY;
  const secret = env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !secret) {
    throw new HttpError(
      503,
      'media_unconfigured',
      'Photo uploads need Cloudinary keys (CLOUDINARY_*). You can paste image links meanwhile.',
    );
  }
  const timestamp = Math.floor(ctx.now().getTime() / 1000);
  const fullFolder = `blushandbae/${folder}`;
  return {
    cloudName,
    apiKey,
    timestamp,
    folder: fullFolder,
    resourceType: kind,
    allowedFormats: ALLOWED_UPLOAD_FORMATS[kind],
    // Everything the browser sends besides the file is signed, so it can't widen the formats.
    signature: cloudinarySignature(
      { allowed_formats: ALLOWED_UPLOAD_FORMATS[kind], folder: fullFolder, timestamp },
      secret,
    ),
  };
}

export function adminCatalogRouter(ctx: RouteContext): Router {
  const { db, env } = ctx;
  const r = Router();
  r.use(requireAdmin(env, db, 'products'));
  r.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });

  // ---------- products ----------

  r.get('/products', async (req, res) => {
    const q = parse(productsQuery, req.query);
    const where: SQL[] = [
      ...(q.status ? [eq(products.status, q.status)] : []),
      ...(q.attention ? [attentionCondition(q.attention)] : []),
      ...(q.categoryId ? [inCategoryTree(q.categoryId)] : []),
      ...(q.tag ? [sql`${q.tag} = any(${products.tags})`] : []),
      ...(q.stock ? [stockCondition(q.stock)] : []),
      ...(q.completeness === 'incomplete' ? [incompleteCondition] : []),
      ...(q.completeness === 'complete' ? [sql`not ${incompleteCondition}`] : []),
      ...(q.minPrice !== undefined ? [sql`${minActivePrice} >= ${q.minPrice}`] : []),
      ...(q.maxPrice !== undefined ? [sql`${minActivePrice} <= ${q.maxPrice}`] : []),
      ...(q.q
        ? [
            or(
              ilike(products.name, `%${q.q}%`),
              ilike(products.slug, `%${q.q}%`),
              sql`exists (select 1 from ${variants} v where v.product_id = ${products.id} and v.sku ilike ${`%${q.q}%`})`,
            ) ?? sql`true`,
          ]
        : []),
    ];
    const cond = where.length ? and(...where) : undefined;
    const [rows, [total]] = await Promise.all([
      db
        .select({ product: products, categoryName: categories.name })
        .from(products)
        .innerJoin(categories, eq(categories.id, products.categoryId))
        .where(cond)
        .orderBy(...PRODUCT_ORDER[q.sort], asc(products.id))
        .limit(q.limit)
        .offset((q.page - 1) * q.limit),
      db.select({ n: count() }).from(products).where(cond),
    ]);
    const ids = rows.map((r) => r.product.id);
    const agg = ids.length
      ? await db
          .select({
            productId: variants.productId,
            minPrice: min(variants.price),
            stock: sum(variants.stock),
            lowest: min(variants.stock),
            n: count(),
          })
          .from(variants)
          .where(and(inArray(variants.productId, ids), eq(variants.isActive, true)))
          .groupBy(variants.productId)
      : [];
    const byId = new Map(agg.map((a) => [a.productId, a]));
    const scores = await completenessFor(
      db,
      rows.map((r) => r.product),
    );
    const items: AdminProductRow[] = rows.map(({ product: p, categoryName }) => {
      const a = byId.get(p.id);
      return {
        tags: p.tags,
        updatedAt: p.updatedAt.toISOString(),
        completeness: scores.get(p.id)?.score ?? 0,
        id: p.id,
        name: p.name,
        slug: p.slug,
        status: p.status,
        categoryName,
        image: p.images[0] ?? null,
        minPrice: a?.minPrice ?? 0,
        stock: Number(a?.stock ?? 0),
        variantCount: a?.n ?? 0,
        lowStock: (a?.lowest ?? 0) <= LOW_STOCK_THRESHOLD,
      };
    });
    res.json({ items, page: q.page, limit: q.limit, total: total?.n ?? 0 });
  });

  /** Every option of every product as CSV (prices in rupees), for editing in a spreadsheet. */
  r.get('/products/export.csv', async (req, res) => {
    const csv = await exportProductsCsv(db);
    await audit(ctx, req, 'product.export', 'product', null, null);
    res
      .set('Content-Type', 'text/csv; charset=utf-8')
      .set(
        'Content-Disposition',
        `attachment; filename="products-${ctx.now().toISOString().slice(0, 10)}.csv"`,
      )
      .send(`\uFEFF${csv}`);
  });

  /** Checks a CSV of prices and stock (commit: false) or applies it (commit: true). */
  r.post('/products/import', async (req, res) => {
    const { csv, commit } = parse(productImportSchema, req.body);
    const result = await importProductsCsv(db, csv, commit);
    if (result.applied) {
      await audit(ctx, req, 'product.import', 'product', null, {
        options: result.changed.length,
        skus: result.changed.slice(0, 50).map((c) => c.sku),
      });
    }
    res.json(result);
  });

  /** One change to many products; dryRun says what would happen without changing anything. */
  r.post('/products/bulk', async (req, res) => {
    const input = parse(bulkActionSchema, req.body);
    const outcomes = await runBulk(db, input, currentAdmin(req));
    const applied = !input.dryRun && outcomes.some((o) => o.result === 'change');
    if (applied) {
      await audit(ctx, req, 'product.bulk', 'product', null, {
        action: input.action,
        value: input.value ?? null,
        ids: outcomes.filter((o) => o.result === 'change').map((o) => o.id),
      });
    }
    res.json({ applied, outcomes });
  });

  r.post('/products/:id/duplicate', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const copy = await duplicateProduct(db, id);
    if (!copy) throw notFound('We couldn’t find that product.');
    await audit(ctx, req, 'product.duplicate', 'product', copy, { from: id });
    res.status(201).json({ product: await productView(db, copy) });
  });

  /** Status and each option's price, MRP and stock, from the product list. */
  r.patch('/products/:id/quick', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const input = parse(productQuickEditSchema, req.body);
    const before = await productView(db, id);
    if (input.status && input.status !== before.status) {
      checkStatusChange(req, before.status, input.status);
      if (input.status === 'active' && !before.variants.some((v) => v.isActive)) {
        throw new HttpError(400, 'validation', 'It has no active option to sell.');
      }
    }
    const own = new Set(before.variants.map((v) => v.id));
    if (input.variants?.some((v) => !own.has(v.id))) {
      throw new HttpError(400, 'validation', 'An option doesn’t belong to this product.');
    }
    await db.transaction(async (tx) => {
      for (const v of input.variants ?? []) {
        await tx
          .update(variants)
          .set({ price: v.price, mrp: v.mrp, stock: v.stock })
          .where(eq(variants.id, v.id));
      }
      await tx
        .update(products)
        .set({ ...(input.status ? { status: input.status } : {}), updatedAt: new Date() })
        .where(eq(products.id, id));
    });
    const after = await productView(db, id);
    await audit(ctx, req, 'product.quick_edit', 'product', id, {
      ...(input.status ? { status: [before.status, input.status] } : {}),
      ...(input.variants
        ? {
            variants: after.variants.map((v) => ({ sku: v.sku, price: v.price, stock: v.stock })),
          }
        : {}),
    });
    res.json({ product: after });
  });

  r.get('/products/:id', async (req, res) => {
    res.json({ product: await productView(db, parse(idSchema, req.params.id)) });
  });

  r.post('/products', async (req, res) => {
    const input = parse(productFormSchema, req.body);
    checkStatusChange(req, null, input.status);
    const id = await saveProduct(db, input, null, env.CLOUDINARY_CLOUD_NAME);
    await audit(ctx, req, 'product.create', 'product', id, { name: input.name, slug: input.slug });
    res.status(201).json({ product: await productView(db, id) });
  });

  r.put('/products/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const input = parse(productFormSchema, req.body);
    const before = await productView(db, id);
    checkStatusChange(req, before.status, input.status);
    await saveProduct(db, input, id, env.CLOUDINARY_CLOUD_NAME);
    const after = await productView(db, id);
    const changed = changes(before, after, PRODUCT_KEYS);
    if (JSON.stringify(before.variants) !== JSON.stringify(after.variants)) {
      changed.variants = after.variants.map((v) => ({
        sku: v.sku,
        price: v.price,
        stock: v.stock,
        isActive: v.isActive,
      }));
    }
    await audit(ctx, req, 'product.update', 'product', id, changed);
    res.json({ product: after });
  });

  /** "Delete" archives: the product leaves the store, its order history stays intact. */
  r.delete('/products/:id', async (req, res) => {
    requirePermission(req, 'products.archive');
    const id = parse(idSchema, req.params.id);
    const done = await db
      .update(products)
      .set({ status: 'archived', updatedAt: new Date() })
      .where(eq(products.id, id))
      .returning({ name: products.name });
    if (done.length === 0) throw notFound('We couldn’t find that product.');
    await audit(ctx, req, 'product.archive', 'product', id, { name: done[0]?.name });
    res.json({ product: await productView(db, id) });
  });

  /**
   * Deletes for good: only when no order ever used one of its options (order lines point at
   * variants). Wishlists, reviews, bundles and collection slots go with it.
   */
  r.delete('/products/:id/permanent', async (req, res) => {
    requirePermission(req, 'products.archive');
    const id = parse(idSchema, req.params.id);
    const name = await db.transaction(async (tx) => {
      const [p] = await tx
        .select({ name: products.name })
        .from(products)
        .where(eq(products.id, id))
        .for('update');
      if (!p) throw notFound('We couldn’t find that product.');
      const [{ n } = { n: 0 }] = await tx
        .select({ n: count() })
        .from(orderItems)
        .innerJoin(variants, eq(variants.id, orderItems.variantId))
        .where(eq(variants.productId, id));
      if (n > 0) {
        throw conflict(
          'This product has orders, so it can’t be deleted. Archive it instead: it leaves the shop and its orders keep their history.',
          'has_orders',
        );
      }
      await tx.delete(variants).where(eq(variants.productId, id));
      await tx.delete(products).where(eq(products.id, id));
      return p.name;
    });
    await audit(ctx, req, 'product.delete', 'product', id, { name });
    res.status(204).end();
  });

  // ---------- categories ----------

  async function listCategories(): Promise<AdminCategory[]> {
    const rows = await db
      .select({ category: categories, n: count(products.id) })
      .from(categories)
      .leftJoin(
        products,
        and(eq(products.categoryId, categories.id), eq(products.status, 'active')),
      )
      .groupBy(categories.id)
      .orderBy(asc(categories.sort), asc(categories.name));
    return rows.map(({ category: c, n }) => ({ ...c, productCount: n }));
  }

  r.get('/categories', async (_req, res) => {
    res.json({ categories: await listCategories() });
  });

  async function saveCategory(req: Request, id: string | null) {
    const input = parse(categoryFormSchema, req.body);
    cloudinaryOnly([input.heroImage], 'heroImage', env.CLOUDINARY_CLOUD_NAME);
    // One level of sub-categories: the parent must be top level, and a category with
    // sub-categories can't move under another one.
    const parentError = (message: string) =>
      new HttpError(400, 'validation', message, { parentId: [message] });
    if (input.parentId) {
      if (input.parentId === id) throw parentError('A category can’t sit under itself.');
      const [parent] = await db
        .select({ parentId: categories.parentId })
        .from(categories)
        .where(eq(categories.id, input.parentId))
        .limit(1);
      if (!parent) throw parentError('That category doesn’t exist.');
      if (parent.parentId) {
        throw parentError('Pick a top-level category: sub-categories go one level deep.');
      }
      if (id) {
        const [child] = await db
          .select({ id: categories.id })
          .from(categories)
          .where(eq(categories.parentId, id))
          .limit(1);
        if (child) {
          throw parentError('It has sub-categories of its own, so it stays at the top level.');
        }
      }
    }
    try {
      if (id) {
        const [before] = await db.select().from(categories).where(eq(categories.id, id)).limit(1);
        if (!before) throw notFound('We couldn’t find that category.');
        await db.update(categories).set(input).where(eq(categories.id, id));
        await audit(
          ctx,
          req,
          'category.update',
          'category',
          id,
          changes(before, { ...before, ...input }, [
            'name',
            'slug',
            'sort',
            'isVisible',
            'heroImage',
            'parentId',
            'icon',
            'description',
          ]),
        );
      } else {
        const [{ top } = { top: null }] = await db
          .select({ top: sql<number | null>`max(${categories.sort})` })
          .from(categories);
        const [row] = await db
          .insert(categories)
          .values({ ...input, sort: input.sort || (top ?? -1) + 1 })
          .returning({ id: categories.id });
        await audit(ctx, req, 'category.create', 'category', row?.id ?? null, { name: input.name });
      }
    } catch (err: unknown) {
      if (isUniqueViolation(err))
        throw conflict('Another category already uses this slug.', 'slug_taken');
      throw err;
    }
  }

  r.post('/categories', async (req, res) => {
    await saveCategory(req, null);
    res.status(201).json({ categories: await listCategories() });
  });

  /** New order for the whole list (drag and drop, or the up and down buttons). */
  r.put('/categories/order', async (req, res) => {
    const { ids } = parse(categoryOrderSchema, req.body);
    const all = await db.select({ id: categories.id }).from(categories);
    if (all.length !== ids.length || !all.every((c) => ids.includes(c.id))) {
      throw conflict('The categories changed meanwhile. Reload and try again.', 'stale_order');
    }
    await db.transaction(async (tx) => {
      for (const [sort, cid] of ids.entries()) {
        await tx.update(categories).set({ sort }).where(eq(categories.id, cid));
      }
    });
    await audit(ctx, req, 'category.reorder', 'category', null, null);
    res.json({ categories: await listCategories() });
  });

  r.put('/categories/:id', async (req, res) => {
    await saveCategory(req, parse(idSchema, req.params.id));
    res.json({ categories: await listCategories() });
  });

  r.delete('/categories/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const [{ n } = { n: 0 }] = await db
      .select({ n: count() })
      .from(products)
      .where(eq(products.categoryId, id));
    if (n > 0) {
      throw conflict(
        `This category still has ${n} ${n === 1 ? 'product' : 'products'} (archived ones count). Move them first.`,
        'not_empty',
      );
    }
    const [child] = await db
      .select({ name: categories.name })
      .from(categories)
      .where(eq(categories.parentId, id))
      .limit(1);
    if (child) {
      throw conflict(
        `It has sub-categories (${child.name}). Move or delete them first.`,
        'has_children',
      );
    }
    const done = await db
      .delete(categories)
      .where(eq(categories.id, id))
      .returning({ name: categories.name });
    if (done.length === 0) throw notFound('We couldn’t find that category.');
    await audit(ctx, req, 'category.delete', 'category', id, { name: done[0]?.name });
    res.json({ categories: await listCategories() });
  });

  // ---------- collections ----------

  /** Live products in visible categories that a collection shows. */
  const liveProduct = and(eq(products.status, 'active'), eq(categories.isVisible, true));

  async function ruleMatches(rules: CollectionRules, limit: number) {
    return db
      .select({ id: products.id, name: products.name })
      .from(products)
      .innerJoin(categories, eq(categories.id, products.categoryId))
      .where(and(liveProduct, collectionRuleCondition(rules)))
      .orderBy(asc(products.name))
      .limit(limit);
  }

  async function listCollections(): Promise<AdminCollection[]> {
    const [rows, links] = await Promise.all([
      db.select().from(collections).orderBy(asc(collections.sort), asc(collections.title)),
      db
        .select({
          collectionId: collectionProducts.collectionId,
          productId: collectionProducts.productId,
          live: sql<boolean>`${products.status} = 'active' and ${categories.isVisible}`,
        })
        .from(collectionProducts)
        .innerJoin(products, eq(products.id, collectionProducts.productId))
        .innerJoin(categories, eq(categories.id, products.categoryId))
        .orderBy(asc(collectionProducts.sort)),
    ]);
    const now = ctx.now();
    return Promise.all(
      rows.map(async (c) => {
        const mine = links.filter((l) => l.collectionId === c.id);
        const productCount =
          c.kind === 'rule' && c.rules
            ? ((
                await db
                  .select({ n: count() })
                  .from(products)
                  .innerJoin(categories, eq(categories.id, products.categoryId))
                  .where(and(liveProduct, collectionRuleCondition(c.rules)))
              )[0]?.n ?? 0)
            : mine.filter((l) => l.live).length;
        return {
          ...c,
          startsAt: c.startsAt?.toISOString() ?? null,
          endsAt: c.endsAt?.toISOString() ?? null,
          productIds: mine.map((l) => l.productId),
          productCount:
            c.kind === 'rule' && c.rules ? Math.min(productCount, c.rules.limit) : productCount,
          showing: c.isVisible && inWindow(c, now),
          landing: readLanding(c.landing),
        };
      }),
    );
  }

  async function saveCollection(req: Request, id: string | null) {
    const input = parse(collectionFormSchema, req.body);
    cloudinaryOnly([input.heroImage], 'heroImage', env.CLOUDINARY_CLOUD_NAME);
    const { productIds, ...rest } = input;
    const fields = {
      ...rest,
      rules: input.kind === 'rule' ? input.rules : null,
      startsAt: input.startsAt ? new Date(input.startsAt) : null,
      endsAt: input.endsAt ? new Date(input.endsAt) : null,
    };
    // A rule collection's products come from its rules, not a list.
    const picked = input.kind === 'manual' ? [...new Set(productIds)] : [];
    try {
      await db.transaction(async (tx) => {
        let cid = id;
        if (cid) {
          const done = await tx
            .update(collections)
            .set(fields)
            .where(eq(collections.id, cid))
            .returning({ id: collections.id });
          if (done.length === 0) throw notFound('We couldn’t find that collection.');
        } else {
          const [row] = await tx
            .insert(collections)
            .values(fields)
            .returning({ id: collections.id });
          cid = row?.id ?? null;
        }
        if (!cid) throw new Error('collection insert returned nothing');
        await tx.delete(collectionProducts).where(eq(collectionProducts.collectionId, cid));
        if (picked.length) {
          await tx
            .insert(collectionProducts)
            .values(picked.map((productId, sort) => ({ collectionId: cid, productId, sort })));
        }
      });
    } catch (err: unknown) {
      if (isUniqueViolation(err))
        throw conflict('Another collection already uses this slug.', 'slug_taken');
      throw err;
    }
    await audit(ctx, req, id ? 'collection.update' : 'collection.create', 'collection', id, {
      title: input.title,
      kind: input.kind,
      products: picked.length,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
    });
  }

  /** What a set of rules would show now (count and the first few), while editing them. */
  r.post('/collections/preview', async (req, res) => {
    const rules = parse(collectionRulesSchema, req.body);
    const [{ n } = { n: 0 }] = await db
      .select({ n: count() })
      .from(products)
      .innerJoin(categories, eq(categories.id, products.categoryId))
      .where(and(liveProduct, collectionRuleCondition(rules)));
    res.json({ total: Math.min(n, rules.limit), sample: await ruleMatches(rules, 12) });
  });

  r.get('/collections', async (_req, res) => {
    res.json({ collections: await listCollections() });
  });
  r.post('/collections', async (req, res) => {
    await saveCollection(req, null);
    res.status(201).json({ collections: await listCollections() });
  });
  r.put('/collections/:id', async (req, res) => {
    await saveCollection(req, parse(idSchema, req.params.id));
    res.json({ collections: await listCollections() });
  });
  /** A collection's landing sections. Saved = live, like every other catalogue edit. */
  r.put('/collections/:id/landing', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const landing = parse(collectionLandingSchema, req.body);
    if (foreignCloudinaryUrl(landing, env.CLOUDINARY_CLOUD_NAME))
      throw foreignImageError('landing');
    const done = await db
      .update(collections)
      .set({ landing })
      .where(eq(collections.id, id))
      .returning({ title: collections.title, slug: collections.slug });
    if (done.length === 0) throw notFound('We couldn’t find that collection.');
    await audit(ctx, req, 'collection.landing', 'collection', id, {
      title: done[0]?.title,
      sections: landing.sections.map((x) => x.type),
    });
    res.json({ collections: await listCollections(), slug: done[0]?.slug });
  });
  r.delete('/collections/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const done = await db
      .delete(collections)
      .where(eq(collections.id, id))
      .returning({ title: collections.title });
    if (done.length === 0) throw notFound('We couldn’t find that collection.');
    await audit(ctx, req, 'collection.delete', 'collection', id, { title: done[0]?.title });
    res.json({ collections: await listCollections() });
  });

  // ---------- gift box setup ----------

  async function giftSetup() {
    const [boxes, wraps] = await Promise.all([
      db.select().from(giftBoxes).orderBy(asc(giftBoxes.sort), asc(giftBoxes.capacity)),
      db.select().from(giftWraps).orderBy(asc(giftWraps.name)),
    ]);
    return { boxes, wraps };
  }

  r.get('/gift-boxes', async (_req, res) => {
    res.json(await giftSetup());
  });

  r.post('/gift-boxes', async (req, res) => {
    const input = parse(giftBoxFormSchema, req.body);
    cloudinaryOnly([input.image], 'image', env.CLOUDINARY_CLOUD_NAME);
    const [row] = await db.insert(giftBoxes).values(input).returning({ id: giftBoxes.id });
    await audit(ctx, req, 'gift_box.create', 'gift_box', row?.id ?? null, { name: input.name });
    res.status(201).json(await giftSetup());
  });

  r.put('/gift-boxes/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const input = parse(giftBoxFormSchema, req.body);
    cloudinaryOnly([input.image], 'image', env.CLOUDINARY_CLOUD_NAME);
    const [before] = await db.select().from(giftBoxes).where(eq(giftBoxes.id, id)).limit(1);
    if (!before) throw notFound('We couldn’t find that box.');
    await db.update(giftBoxes).set(input).where(eq(giftBoxes.id, id));
    await audit(
      ctx,
      req,
      'gift_box.update',
      'gift_box',
      id,
      changes(before, { ...before, ...input }, [
        'name',
        'capacity',
        'price',
        'image',
        'sort',
        'isActive',
      ]),
    );
    res.json(await giftSetup());
  });

  r.post('/gift-wraps', async (req, res) => {
    const input = parse(giftWrapFormSchema, req.body);
    const [row] = await db.insert(giftWraps).values(input).returning({ id: giftWraps.id });
    await audit(ctx, req, 'gift_wrap.create', 'gift_wrap', row?.id ?? null, { name: input.name });
    res.status(201).json(await giftSetup());
  });

  r.put('/gift-wraps/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const input = parse(giftWrapFormSchema, req.body);
    const [before] = await db.select().from(giftWraps).where(eq(giftWraps.id, id)).limit(1);
    if (!before) throw notFound('We couldn’t find that ribbon.');
    await db.update(giftWraps).set(input).where(eq(giftWraps.id, id));
    await audit(
      ctx,
      req,
      'gift_wrap.update',
      'gift_wrap',
      id,
      changes(before, { ...before, ...input }, ['name', 'hex', 'price', 'isActive']),
    );
    res.json(await giftSetup());
  });

  return r;
}
