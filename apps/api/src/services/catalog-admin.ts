/**
 * Catalogue management helpers (content studio, Phase 4): which products a rule collection holds,
 * the completeness score, duplicating a product, bulk actions, and the prices-and-stock CSV.
 * Prices and stock stay on variants; nothing here stores them anywhere else.
 */
import {
  hasPermission,
  LOW_STOCK_THRESHOLD,
  mediaBaseUrl,
  paiseFromRupees,
  parseCsv,
  PRODUCT_CSV_COLUMNS,
  productCompleteness,
  productStatusPermissions,
  rupeesText,
  toCsv,
  DESCRIPTION_MIN,
  type BulkActionInput,
  type BulkOutcome,
  type CollectionRules,
  type Completeness,
  type ImportResult,
  type ImportRowChange,
  type ProductStatus,
  type StaffPrincipal,
} from '@bb/shared';
import {
  and,
  arrayOverlaps,
  asc,
  count,
  eq,
  gte,
  inArray,
  max,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { Db } from '../db/client';
import { searchTextFor } from '../db/seed-db';
import {
  bundles,
  categories,
  collectionProducts,
  collections,
  mediaAssets,
  productRelations,
  products,
  variants,
} from '../db/schema';

// ---------- rule collections ----------

/** The cheapest active option's price, for any product row. */
const minActivePrice = sql`(select min(v.price) from ${variants} v where v.product_id = ${products.id} and v.is_active)`;
/** Total stock over active options. */
export const activeStockOf = sql`coalesce((select sum(v.stock) from ${variants} v where v.product_id = ${products.id} and v.is_active), 0)`;

/** Products a rule collection holds (whatever their status; callers add "live only"). */
export function collectionRuleCondition(rules: CollectionRules): SQL {
  const parts: SQL[] = [];
  if (rules.categoryIds.length) {
    // A top-level category includes its sub-categories.
    parts.push(
      or(
        inArray(products.categoryId, rules.categoryIds),
        inArray(
          products.categoryId,
          sql`(select c.id from ${categories} c where c.parent_id in (${sql.join(
            rules.categoryIds.map((id) => sql`${id}`),
            sql`, `,
          )}))`,
        ),
      ) ?? sql`false`,
    );
  }
  if (rules.tags.length) parts.push(arrayOverlaps(products.tags, rules.tags));
  if (rules.minPrice !== null) parts.push(sql`${minActivePrice} >= ${rules.minPrice}`);
  if (rules.maxPrice !== null) parts.push(sql`${minActivePrice} <= ${rules.maxPrice}`);
  if (rules.inStockOnly) parts.push(sql`${activeStockOf} > 0`);
  // Days are Indian days: a product added at 00:30 IST on the 1st counts for "after the 1st".
  if (rules.addedAfter) {
    parts.push(gte(products.createdAt, new Date(`${rules.addedAfter}T00:00:00+05:30`)));
  }
  return parts.length ? (and(...parts) ?? sql`true`) : sql`false`;
}

// ---------- completeness ----------

/** Products that miss at least one completeness check (mirrors productCompleteness). */
export const incompleteCondition = sql`(
  cardinality(${products.images}) = 0
  or exists (
    select 1 from unnest(${products.images}) as u(link)
    where not exists (
      select 1 from ${mediaAssets} m where m.url = split_part(u.link, '#', 1) and m.alt <> ''
    )
  )
  or length(trim(${products.description})) < ${DESCRIPTION_MIN}
  or trim(${products.shortDescription}) = ''
  or ${products.seoTitle} is null
  or ${products.seoDescription} is null
  or not exists (
    select 1 from ${variants} v where v.product_id = ${products.id} and v.is_active and v.stock > 0
  )
)`;

type ProductRow = typeof products.$inferSelect;

/** Completeness for each product given. */
export async function completenessFor(
  db: Db,
  rows: readonly ProductRow[],
): Promise<Map<string, Completeness>> {
  const result = new Map<string, Completeness>();
  if (!rows.length) return result;
  const ids = rows.map((r) => r.id);
  const links = [...new Set(rows.flatMap((r) => r.images.map(mediaBaseUrl)))];
  const [stock, described] = await Promise.all([
    db
      .select({ productId: variants.productId, n: count() })
      .from(variants)
      .where(
        and(
          inArray(variants.productId, ids),
          eq(variants.isActive, true),
          sql`${variants.stock} > 0`,
        ),
      )
      .groupBy(variants.productId),
    links.length
      ? db
          .select({ url: mediaAssets.url })
          .from(mediaAssets)
          .where(and(inArray(mediaAssets.url, links), sql`${mediaAssets.alt} <> ''`))
      : Promise.resolve([]),
  ]);
  const inStock = new Map(stock.map((s) => [s.productId, s.n]));
  const hasText = new Set(described.map((d) => d.url));
  for (const p of rows) {
    result.set(
      p.id,
      productCompleteness({
        images: p.images,
        describedPhotos: p.images.filter((u) => hasText.has(mediaBaseUrl(u))).length,
        description: p.description,
        shortDescription: p.shortDescription,
        seoTitle: p.seoTitle,
        seoDescription: p.seoDescription,
        inStockVariants: inStock.get(p.id) ?? 0,
      }),
    );
  }
  return result;
}

/** Each photo's library description, in order ('' when none). */
export async function photoDescriptions(db: Db, images: readonly string[]): Promise<string[]> {
  if (!images.length) return [];
  const rows = await db
    .select({ url: mediaAssets.url, alt: mediaAssets.alt })
    .from(mediaAssets)
    .where(inArray(mediaAssets.url, images.map(mediaBaseUrl)));
  const alt = new Map(rows.map((r) => [r.url, r.alt]));
  return images.map((u) => alt.get(mediaBaseUrl(u)) ?? '');
}

// ---------- duplicate ----------

const SKU_MAX = 40;

/** The first free value of `make(n)` for n = 1, 2, … */
async function firstFree(taken: (v: string) => Promise<boolean>, make: (n: number) => string) {
  for (let n = 1; n < 1000; n++) {
    const v = make(n);
    if (!(await taken(v))) return v;
  }
  throw new Error('no free name');
}

/**
 * Copies a product as a draft: same details, options (new SKUs, no stock), photos, bundle details
 * and hand-picked related products. Collections, reviews and ratings stay with the original.
 */
export async function duplicateProduct(db: Db, id: string): Promise<string | null> {
  return db.transaction(async (tx) => {
    const [p] = await tx.select().from(products).where(eq(products.id, id)).limit(1);
    if (!p) return null;
    const slugTaken = async (slug: string) =>
      (await tx.select({ id: products.id }).from(products).where(eq(products.slug, slug))).length >
      0;
    const base = p.slug.slice(0, 110);
    const slug = await firstFree(slugTaken, (n) =>
      n === 1 ? `${base}-copy` : `${base}-copy-${String(n)}`,
    );
    const now = new Date();
    const [copy] = await tx
      .insert(products)
      .values({
        ...p,
        id: undefined,
        slug,
        name: `${p.name} (copy)`.slice(0, 120),
        status: 'draft',
        ratingAvg: 0,
        ratingCount: 0,
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: products.id });
    if (!copy) throw new Error('product copy returned nothing');

    const vs = await tx
      .select()
      .from(variants)
      .where(eq(variants.productId, id))
      .orderBy(asc(variants.sort));
    for (const v of vs) {
      const skuTaken = async (sku: string) =>
        (await tx.select({ id: variants.id }).from(variants).where(eq(variants.sku, sku))).length >
        0;
      const sku = await firstFree(skuTaken, (n) => {
        const tail = n === 1 ? '-C' : `-C${String(n)}`;
        return `${v.sku.slice(0, SKU_MAX - tail.length)}${tail}`;
      });
      await tx.insert(variants).values({ ...v, id: undefined, productId: copy.id, sku, stock: 0 });
    }
    const [bundle] = await tx.select().from(bundles).where(eq(bundles.productId, id)).limit(1);
    if (bundle) {
      await tx
        .insert(bundles)
        .values({ productId: copy.id, occasions: bundle.occasions, inside: bundle.inside });
    }
    const rel = await tx.select().from(productRelations).where(eq(productRelations.productId, id));
    if (rel.length) {
      await tx.insert(productRelations).values(rel.map((r) => ({ ...r, productId: copy.id })));
    }
    return copy.id;
  });
}

// ---------- bulk actions ----------

const STATUS_FOR: Partial<Record<BulkActionInput['action'], ProductStatus>> = {
  publish: 'active',
  draft: 'draft',
  archive: 'archived',
  unarchive: 'draft',
};

/** Works out (and, unless it's a dry run, makes) a bulk change, product by product. */
export async function runBulk(
  db: Db,
  input: BulkActionInput,
  admin: StaffPrincipal,
): Promise<BulkOutcome[]> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({
        id: products.id,
        name: products.name,
        status: products.status,
        isFeatured: products.isFeatured,
        tags: products.tags,
        categoryId: products.categoryId,
      })
      .from(products)
      .where(inArray(products.id, input.ids))
      .for('update');
    const options = await tx
      .select({ productId: variants.productId, n: count() })
      .from(variants)
      .where(and(inArray(variants.productId, input.ids), eq(variants.isActive, true)))
      .groupBy(variants.productId);
    const activeOptions = new Map(options.map((o) => [o.productId, o.n]));
    const byId = new Map(
      rows.map((r) => [r.id, { ...r, activeOptions: activeOptions.get(r.id) ?? 0 }]),
    );

    let target: { kind: 'category' | 'collection'; ok: boolean; reason?: string } | null = null;
    if (input.action === 'set-category' && input.value) {
      const [cat] = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(eq(categories.id, input.value));
      target = { kind: 'category', ok: Boolean(cat), reason: 'That category doesn’t exist.' };
    }
    let collectionLinks = new Set<string>();
    if (input.action === 'add-to-collection' && input.value) {
      const [col] = await tx
        .select({ id: collections.id, kind: collections.kind })
        .from(collections)
        .where(eq(collections.id, input.value));
      target = {
        kind: 'collection',
        ok: col?.kind === 'manual',
        reason: col
          ? 'That collection picks its products by rules.'
          : 'That collection doesn’t exist.',
      };
      collectionLinks = new Set(
        (
          await tx
            .select({ productId: collectionProducts.productId })
            .from(collectionProducts)
            .where(eq(collectionProducts.collectionId, input.value))
        ).map((l) => l.productId),
      );
    }

    const outcomes: BulkOutcome[] = [];
    const changeIds: string[] = [];
    for (const pid of input.ids) {
      const p = byId.get(pid);
      if (!p) {
        outcomes.push({
          id: pid,
          name: 'unknown product',
          result: 'refused',
          reason: 'Not found.',
        });
        continue;
      }
      const out = (result: BulkOutcome['result'], reason?: string) => {
        outcomes.push({ id: p.id, name: p.name, result, ...(reason ? { reason } : {}) });
        if (result === 'change') changeIds.push(p.id);
      };
      if (target && !target.ok) {
        out('refused', target.reason);
        continue;
      }
      const status = STATUS_FOR[input.action];
      if (status) {
        if (input.action === 'unarchive' && p.status !== 'archived') out('same');
        else if (p.status === status) out('same');
        else {
          const missing = productStatusPermissions(p.status, status).find(
            (perm) => !hasPermission(admin, perm),
          );
          if (missing)
            out(
              'refused',
              `Your account can’t ${status === 'active' ? 'make products live' : 'archive products'}.`,
            );
          else if (status === 'active' && p.activeOptions === 0) {
            out('refused', 'It has no active option to sell.');
          } else out('change');
        }
        continue;
      }
      switch (input.action) {
        case 'feature':
          out(p.isFeatured ? 'same' : 'change');
          break;
        case 'unfeature':
          out(p.isFeatured ? 'change' : 'same');
          break;
        case 'add-tag':
          if (p.tags.includes(input.value ?? '')) out('same');
          else if (p.tags.length >= 20) out('refused', 'It already has 20 tags.');
          else out('change');
          break;
        case 'remove-tag':
          out(p.tags.includes(input.value ?? '') ? 'change' : 'same');
          break;
        case 'set-category':
          out(p.categoryId === input.value ? 'same' : 'change');
          break;
        case 'add-to-collection':
          out(collectionLinks.has(p.id) ? 'same' : 'change');
          break;
        default:
          out('refused', 'Unknown action.');
      }
    }

    if (input.dryRun || !changeIds.length) return outcomes;

    const now = new Date();
    const where = inArray(products.id, changeIds);
    const status = STATUS_FOR[input.action];
    const value = input.value ?? '';
    if (status) {
      await tx.update(products).set({ status, updatedAt: now }).where(where);
    } else if (input.action === 'feature' || input.action === 'unfeature') {
      await tx
        .update(products)
        .set({ isFeatured: input.action === 'feature', updatedAt: now })
        .where(where);
    } else if (input.action === 'add-tag') {
      await tx
        .update(products)
        .set({ tags: sql`array_append(${products.tags}, ${value})`, updatedAt: now })
        .where(where);
    } else if (input.action === 'remove-tag') {
      await tx
        .update(products)
        .set({ tags: sql`array_remove(${products.tags}, ${value})`, updatedAt: now })
        .where(where);
    } else if (input.action === 'set-category') {
      await tx.update(products).set({ categoryId: value, updatedAt: now }).where(where);
    } else if (input.action === 'add-to-collection') {
      const [{ top } = { top: null }] = await tx
        .select({ top: max(collectionProducts.sort) })
        .from(collectionProducts)
        .where(eq(collectionProducts.collectionId, value));
      const start = (top ?? -1) + 1;
      await tx
        .insert(collectionProducts)
        .values(
          changeIds.map((productId, i) => ({ collectionId: value, productId, sort: start + i })),
        )
        .onConflictDoNothing();
    }
    // Tags and category feed the search text.
    if (['add-tag', 'remove-tag', 'set-category'].includes(input.action)) {
      await refreshSearchText(tx, changeIds);
    }
    return outcomes;
  });
}

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

async function refreshSearchText(tx: Tx, ids: string[]) {
  const rows = await tx
    .select({ id: products.id, name: products.name, tags: products.tags, cat: categories.name })
    .from(products)
    .innerJoin(categories, eq(categories.id, products.categoryId))
    .where(inArray(products.id, ids));
  for (const r of rows) {
    await tx
      .update(products)
      .set({ searchText: searchTextFor(r.name, r.tags, r.cat) })
      .where(eq(products.id, r.id));
  }
}

// ---------- CSV ----------

/** Every option of every product (archived too), one row each. */
export async function exportProductsCsv(db: Db): Promise<string> {
  const rows = await db
    .select({
      sku: variants.sku,
      product: products.name,
      option: variants.name,
      status: products.status,
      category: categories.slug,
      price: variants.price,
      mrp: variants.mrp,
      stock: variants.stock,
      active: variants.isActive,
    })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .innerJoin(categories, eq(categories.id, products.categoryId))
    .orderBy(asc(products.name), asc(variants.sort), asc(variants.sku));
  return toCsv([
    [...PRODUCT_CSV_COLUMNS],
    ...rows.map((r) => [
      r.sku,
      r.product,
      r.option,
      r.status,
      r.category,
      rupeesText(r.price),
      rupeesText(r.mrp),
      String(r.stock),
      r.active ? 'yes' : 'no',
    ]),
  ]);
}

const MAX_IMPORT_ROWS = 5000;

function readActive(text: string): boolean | null {
  const t = text.trim().toLowerCase();
  if (['yes', 'y', 'true', '1'].includes(t)) return true;
  if (['no', 'n', 'false', '0'].includes(t)) return false;
  return null;
}

/**
 * Updates price, MRP, stock and "active" for the SKUs in the file. Checks everything first; a
 * file with any problem changes nothing. Never creates or deletes products or options.
 */
export async function importProductsCsv(
  db: Db,
  csv: string,
  commit: boolean,
): Promise<ImportResult> {
  const table = parseCsv(csv);
  const header = (table[0] ?? []).map((h) => h.trim().toLowerCase());
  const col = (name: string) => header.indexOf(name);
  const errors: ImportResult['errors'] = [];
  const empty = { applied: false, rows: 0, changed: [], unchanged: 0 };
  if (col('sku') === -1) {
    return { ...empty, errors: [{ line: 1, message: 'The first row needs a “sku” column.' }] };
  }
  if (!['price', 'mrp', 'stock', 'active'].some((c) => col(c) !== -1)) {
    return {
      ...empty,
      errors: [
        { line: 1, message: 'Add at least one of the price, mrp, stock or active columns.' },
      ],
    };
  }
  const body = table.slice(1);
  if (body.length > MAX_IMPORT_ROWS) {
    return {
      ...empty,
      errors: [{ line: 1, message: `Import at most ${String(MAX_IMPORT_ROWS)} rows at a time.` }],
    };
  }

  const skus = body.map((r) => (r[col('sku')] ?? '').trim().toUpperCase()).filter(Boolean);
  const existing = skus.length
    ? await db
        .select({ variant: variants, product: products.name })
        .from(variants)
        .innerJoin(products, eq(products.id, variants.productId))
        .where(inArray(variants.sku, [...new Set(skus)]))
    : [];
  const bySku = new Map(existing.map((e) => [e.variant.sku, e]));

  const seen = new Set<string>();
  const changed: ImportRowChange[] = [];
  const updates: {
    id: string;
    productId: string;
    price: number;
    mrp: number;
    stock: number;
    isActive: boolean;
  }[] = [];
  let unchanged = 0;
  body.forEach((r, i) => {
    const line = i + 2;
    const cell = (name: string) => {
      const c = col(name);
      return c === -1 ? '' : (r[c] ?? '').trim();
    };
    const sku = cell('sku').toUpperCase();
    if (!sku) {
      errors.push({ line, message: 'The SKU is empty.' });
      return;
    }
    if (seen.has(sku)) {
      errors.push({ line, message: `${sku} appears more than once.` });
      return;
    }
    seen.add(sku);
    const found = bySku.get(sku);
    if (!found) {
      errors.push({
        line,
        message: `No option has the SKU ${sku}. The import only updates existing options.`,
      });
      return;
    }
    const v = found.variant;
    const next = { price: v.price, mrp: v.mrp, stock: v.stock, isActive: v.isActive };
    const problems: string[] = [];
    if (cell('price')) {
      const p = paiseFromRupees(cell('price'));
      if (p === null || p <= 0) problems.push('the price isn’t an amount above 0');
      else next.price = p;
    }
    if (cell('mrp')) {
      const p = paiseFromRupees(cell('mrp'));
      if (p === null) problems.push('the MRP isn’t an amount');
      else next.mrp = p;
    }
    if (cell('stock')) {
      const n = Number(cell('stock'));
      if (!Number.isInteger(n) || n < 0 || n > 100_000)
        problems.push('stock must be a whole number from 0 to 100000');
      else next.stock = n;
    }
    if (cell('active')) {
      const a = readActive(cell('active'));
      if (a === null) problems.push('active must be yes or no');
      else next.isActive = a;
    }
    if (!problems.length && next.mrp < next.price) problems.push('the MRP is below the price');
    if (problems.length) {
      errors.push({ line, message: `${sku}: ${problems.join('; ')}.` });
      return;
    }
    const diff: ImportRowChange['changes'] = [];
    if (next.price !== v.price)
      diff.push({ field: 'price', from: rupeesText(v.price), to: rupeesText(next.price) });
    if (next.mrp !== v.mrp)
      diff.push({ field: 'mrp', from: rupeesText(v.mrp), to: rupeesText(next.mrp) });
    if (next.stock !== v.stock)
      diff.push({ field: 'stock', from: String(v.stock), to: String(next.stock) });
    if (next.isActive !== v.isActive) {
      diff.push({
        field: 'active',
        from: v.isActive ? 'yes' : 'no',
        to: next.isActive ? 'yes' : 'no',
      });
    }
    if (!diff.length) {
      unchanged += 1;
      return;
    }
    changed.push({ line, sku, product: found.product, option: v.name, changes: diff });
    updates.push({ id: v.id, productId: v.productId, ...next });
  });

  const result = { rows: body.length, changed, unchanged, errors };
  if (!commit || errors.length || !updates.length) return { ...result, applied: false };
  await db.transaction(async (tx) => {
    for (const u of updates) {
      await tx
        .update(variants)
        .set({ price: u.price, mrp: u.mrp, stock: u.stock, isActive: u.isActive })
        .where(eq(variants.id, u.id));
    }
    await tx
      .update(products)
      .set({ updatedAt: new Date() })
      .where(inArray(products.id, [...new Set(updates.map((u) => u.productId))]));
  });
  return { ...result, applied: true };
}

// ---------- admin product list filters ----------

export function stockCondition(filter: 'in' | 'low' | 'out'): SQL {
  if (filter === 'out') return sql`${activeStockOf} = 0`;
  if (filter === 'low') return sql`${activeStockOf} between 1 and ${LOW_STOCK_THRESHOLD}`;
  return sql`${activeStockOf} > 0`;
}

/** A category and its sub-categories. */
export function inCategoryTree(categoryId: string): SQL {
  return (
    or(
      eq(products.categoryId, categoryId),
      inArray(
        products.categoryId,
        sql`(select c.id from ${categories} c where c.parent_id = ${categoryId})`,
      ),
    ) ?? sql`false`
  );
}
