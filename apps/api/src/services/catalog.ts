/**
 * Catalogue reads (section 10, /api/catalog/*). Only active products in visible categories are
 * ever returned. Prices come from variants: a product's price is its cheapest active variant.
 */
import {
  inWindow,
  productBadge,
  type BagVariant,
  type CatalogQuery,
  type CategorySummary,
  type CollectionDetail,
  type CollectionSummary,
  type HomeData,
  type ProductListResponse,
  type ProductDetail,
  type ProductSummary,
  type SearchSuggestionsResponse,
  readLanding,
} from '@bb/shared';
import {
  and,
  arrayContains,
  arrayOverlaps,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { Db } from '../db/client';
import {
  categories,
  collectionProducts,
  collections,
  productRelations,
  products,
  variants,
} from '../db/schema';
import { collectionRuleCondition, photoDescriptions } from './catalog-admin';

const RAIL_SIZE = 8;

/** Escapes LIKE wildcards in user input. */
export function likePattern(input: string): string {
  return `%${input.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export function createCatalogService(db: Db, now: () => Date = () => new Date()) {
  /** Cheapest price and total stock over active variants, per product. */
  const va = db
    .select({
      productId: variants.productId,
      minPrice: sql<number>`min(${variants.price})::int`.as('min_price'),
      totalStock: sql<number>`coalesce(sum(${variants.stock}), 0)::int`.as('total_stock'),
    })
    .from(variants)
    .where(eq(variants.isActive, true))
    .groupBy(variants.productId)
    .as('va');

  const visible = [eq(products.status, 'active'), eq(categories.isVisible, true)];

  /** Builds card data for the given product IDs, keeping their order. */
  async function hydrate(ids: readonly string[]): Promise<ProductSummary[]> {
    if (ids.length === 0) return [];
    const rows = await db
      .select({ product: products, categorySlug: categories.slug })
      .from(products)
      .innerJoin(categories, eq(categories.id, products.categoryId))
      .where(inArray(products.id, [...ids]));
    const vrows = await db
      .select()
      .from(variants)
      .where(and(inArray(variants.productId, [...ids]), eq(variants.isActive, true)))
      .orderBy(asc(variants.sort), asc(variants.price));

    const byProduct = new Map<string, (typeof vrows)[number][]>();
    for (const v of vrows) {
      const list = byProduct.get(v.productId) ?? [];
      list.push(v);
      byProduct.set(v.productId, list);
    }

    const summaries = new Map<string, ProductSummary>();
    for (const { product: p, categorySlug } of rows) {
      const vs = byProduct.get(p.id) ?? [];
      const cheapest = vs.reduce<(typeof vs)[number] | undefined>(
        (best, v) => (!best || v.price < best.price ? v : best),
        undefined,
      );
      if (!cheapest) continue; // no active variant: not sellable, not shown
      const stockLeft = vs.reduce((n, v) => n + v.stock, 0);
      const firstInStock = vs.find((v) => v.stock > 0);
      summaries.set(p.id, {
        id: p.id,
        slug: p.slug,
        name: p.name,
        price: cheapest.price,
        mrp: cheapest.mrp,
        badge: productBadge({
          hasPersonalisation: p.personalisation !== null,
          isNew: p.isNew,
          isFeatured: p.isFeatured,
          tags: p.tags,
        }),
        images: p.images,
        rating: p.ratingCount > 0 ? { average: p.ratingAvg, count: p.ratingCount } : null,
        stockLeft,
        swatches: vs.flatMap((v) => (v.swatchHex ? [{ name: v.name, hex: v.swatchHex }] : [])),
        categorySlug,
        tags: p.tags,
        isNew: p.isNew,
        quickAddVariantId: p.personalisation === null ? (firstInStock?.id ?? null) : null,
      });
    }
    return ids.flatMap((id) => {
      const s = summaries.get(id);
      return s ? [s] : [];
    });
  }

  async function findIds(where: SQL[], orderBy: SQL[], limit: number, offset = 0) {
    const rows = await db
      .select({ id: products.id })
      .from(products)
      .innerJoin(categories, eq(categories.id, products.categoryId))
      .innerJoin(va, eq(va.productId, products.id))
      .where(and(...visible, ...where))
      .orderBy(...orderBy, asc(products.id))
      .limit(limit)
      .offset(offset);
    return rows.map((r) => r.id);
  }

  /** How many products in the filtered set carry each tag. */
  async function tagFacets(where: SQL[]): Promise<Record<string, number>> {
    const rows = await db
      .select({ tags: products.tags })
      .from(products)
      .innerJoin(categories, eq(categories.id, products.categoryId))
      .innerJoin(va, eq(va.productId, products.id))
      .where(and(...visible, ...where));
    const counts: Record<string, number> = {};
    for (const r of rows) for (const t of r.tags) counts[t] = (counts[t] ?? 0) + 1;
    return counts;
  }

  async function countProducts(where: SQL[]): Promise<number> {
    const [row] = await db
      .select({ n: count() })
      .from(products)
      .innerJoin(categories, eq(categories.id, products.categoryId))
      .innerJoin(va, eq(va.productId, products.id))
      .where(and(...visible, ...where));
    return row?.n ?? 0;
  }

  function orderFor(sort: CatalogQuery['sort']): SQL[] {
    switch (sort) {
      case 'newest':
        return [desc(products.createdAt)];
      case 'price_asc':
        return [asc(va.minPrice), asc(products.name)];
      case 'price_desc':
        return [desc(va.minPrice), asc(products.name)];
      case 'top_rated':
        return [desc(products.ratingAvg), desc(products.ratingCount), asc(products.name)];
      case 'featured':
        return [desc(products.isFeatured), desc(products.createdAt), asc(products.name)];
    }
  }

  function filtersFor(q: CatalogQuery): SQL[] {
    const where: SQL[] = [];
    if (q.category) {
      // A top-level category shows its sub-categories' products too.
      where.push(
        or(
          eq(categories.slug, q.category),
          sql`${categories.parentId} = (select c.id from ${categories} c where c.slug = ${q.category})`,
        ) ?? sql`false`,
      );
    }
    if (q.q) {
      const text = q.q.trim();
      const match = or(
        sql`${products.searchVector} @@ websearch_to_tsquery('simple', ${text})`,
        ilike(products.searchText, likePattern(text.toLowerCase())),
      );
      if (match) where.push(match);
    }
    if (q.min !== undefined) where.push(gte(va.minPrice, q.min));
    if (q.max !== undefined) where.push(lte(va.minPrice, q.max));
    if (q.tag !== undefined) {
      const tags = (Array.isArray(q.tag) ? q.tag : [q.tag]).map((t) => t.toLowerCase());
      if (tags.length) where.push(arrayContains(products.tags, tags));
    }
    if (q.anyTag !== undefined) {
      const any = (Array.isArray(q.anyTag) ? q.anyTag : [q.anyTag]).map((t) => t.toLowerCase());
      if (any.length) where.push(arrayOverlaps(products.tags, any));
    }
    if (q.inStock) where.push(gt(va.totalStock, 0));
    return where;
  }

  async function categorySummaries(): Promise<CategorySummary[]> {
    const rows = await db
      .select({
        id: categories.id,
        slug: categories.slug,
        name: categories.name,
        heroImage: categories.heroImage,
        parentId: categories.parentId,
        icon: categories.icon,
        description: categories.description,
        own: sql<number>`count(${products.id}) filter (where ${products.status} = 'active')::int`,
      })
      .from(categories)
      .leftJoin(products, eq(products.categoryId, categories.id))
      .where(eq(categories.isVisible, true))
      .groupBy(categories.id)
      .orderBy(asc(categories.sort), asc(categories.name));
    // A top-level category counts its visible sub-categories' products as well.
    return rows.map(({ own, ...c }) => ({
      ...c,
      productCount:
        own +
        rows.filter((child) => child.parentId === c.id).reduce((n, child) => n + child.own, 0),
    }));
  }

  /** Visible, in-window collections with their rows. */
  async function liveCollections() {
    const rows = await db
      .select()
      .from(collections)
      .where(eq(collections.isVisible, true))
      .orderBy(asc(collections.sort), asc(collections.title));
    const at = now();
    return rows.filter((c) => inWindow(c, at));
  }

  /** Products a collection holds (manual: its list; rule: what its rules match). */
  async function collectionCondition(slug: string): Promise<SQL> {
    const c = (await liveCollections()).find((x) => x.slug === slug);
    if (!c) return sql`false`;
    if (c.kind === 'rule') return c.rules ? collectionRuleCondition(c.rules) : sql`false`;
    return inArray(
      products.id,
      db
        .select({ id: collectionProducts.productId })
        .from(collectionProducts)
        .where(eq(collectionProducts.collectionId, c.id)),
    );
  }

  async function collectionSummaries(): Promise<CollectionSummary[]> {
    const live = await liveCollections();
    return Promise.all(
      live.map(async (c) => {
        const n =
          c.kind === 'rule'
            ? c.rules
              ? Math.min(await countProducts([collectionRuleCondition(c.rules)]), c.rules.limit)
              : 0
            : await countProducts([
                inArray(
                  products.id,
                  db
                    .select({ id: collectionProducts.productId })
                    .from(collectionProducts)
                    .where(eq(collectionProducts.collectionId, c.id)),
                ),
              ]);
        return {
          id: c.id,
          slug: c.slug,
          title: c.title,
          story: c.story,
          heroImage: c.heroImage,
          productCount: n,
        };
      }),
    );
  }

  const RULE_ORDER = {
    featured: () => [desc(products.isFeatured), desc(products.createdAt)],
    newest: () => [desc(products.createdAt)],
    price_asc: () => [asc(va.minPrice)],
    price_desc: () => [desc(va.minPrice)],
  };

  return {
    categories: categorySummaries,
    collections: collectionSummaries,

    async collection(slug: string): Promise<CollectionDetail | null> {
      const all = await collectionSummaries();
      const summary = all.find((c) => c.slug === slug);
      if (!summary) return null;
      const [row] = await db.select().from(collections).where(eq(collections.id, summary.id));
      // Only the sections switched on; anything that no longer fits its schema is left out.
      const landing = readLanding(row?.landing).sections.filter((x) => x.visible);
      if (row?.kind === 'rule' && row.rules) {
        const ids = await findIds(
          [collectionRuleCondition(row.rules)],
          RULE_ORDER[row.rules.sort](),
          row.rules.limit,
        );
        return { ...summary, products: await hydrate(ids), landing };
      }
      const ids = await db
        .select({ id: products.id })
        .from(collectionProducts)
        .innerJoin(products, eq(products.id, collectionProducts.productId))
        .innerJoin(categories, eq(categories.id, products.categoryId))
        .where(and(eq(collectionProducts.collectionId, summary.id), ...visible))
        .orderBy(asc(collectionProducts.sort));
      return { ...summary, products: await hydrate(ids.map((r) => r.id)), landing };
    },

    async listProducts(q: CatalogQuery): Promise<ProductListResponse> {
      const where = filtersFor(q);
      if (q.collection) where.push(await collectionCondition(q.collection));
      const [total, ids, tags] = await Promise.all([
        countProducts(where),
        findIds(where, orderFor(q.sort), q.limit, (q.page - 1) * q.limit),
        // Tag counts ignore the tag filter itself, so other options keep their numbers.
        tagFacets([
          ...filtersFor({ ...q, tag: undefined, anyTag: undefined }),
          ...where.slice(filtersFor(q).length),
        ]),
      ]);
      return { items: await hydrate(ids), page: q.page, limit: q.limit, total, facets: { tags } };
    },

    async home(): Promise<HomeData> {
      const [cats, newIds, underIds, bestIds, hamperIds, giftIds, cols] = await Promise.all([
        categorySummaries(),
        findIds([eq(products.isNew, true)], [desc(products.createdAt)], RAIL_SIZE),
        findIds([lte(va.minPrice, 499_00), gt(va.totalStock, 0)], [asc(va.minPrice)], RAIL_SIZE),
        findIds(
          [
            or(eq(products.isFeatured, true), arrayContains(products.tags, ['bestseller'])) ??
              sql`true`,
          ],
          [desc(products.ratingCount), desc(products.createdAt)],
          RAIL_SIZE,
        ),
        findIds([eq(categories.slug, 'hampers')], [desc(products.isFeatured), asc(va.minPrice)], 6),
        findIds(
          [
            or(arrayContains(products.tags, ['gift pick']), eq(categories.slug, 'hampers')) ??
              sql`true`,
          ],
          [desc(products.isFeatured), asc(va.minPrice)],
          RAIL_SIZE,
        ),
        collectionSummaries(),
      ]);
      const [newArrivals, under499, bestsellers, hampers, gifts] = await Promise.all([
        hydrate(newIds),
        hydrate(underIds),
        hydrate(bestIds),
        hydrate(hamperIds),
        hydrate(giftIds),
      ]);
      return {
        categories: cats.filter((c) => c.productCount > 0),
        newArrivals,
        under499,
        bestsellers,
        hampers,
        gifts,
        collections: cols.filter((c) => c.productCount > 0),
      };
    },

    async product(slug: string): Promise<ProductDetail | null> {
      const [row] = await db
        .select({ product: products, category: { slug: categories.slug, name: categories.name } })
        .from(products)
        .innerJoin(categories, eq(categories.id, products.categoryId))
        .where(and(eq(products.slug, slug), ...visible))
        .limit(1);
      if (!row) return null;
      const p = row.product;
      const [summary] = await hydrate([p.id]);
      if (!summary) return null;
      const vs = await db
        .select()
        .from(variants)
        .where(and(eq(variants.productId, p.id), eq(variants.isActive, true)))
        .orderBy(asc(variants.sort), asc(variants.price));

      // Hand-picked products first; the shop fills empty slots automatically.
      const picks = await db
        .select({ kind: productRelations.kind, id: productRelations.relatedId })
        .from(productRelations)
        .where(eq(productRelations.productId, p.id))
        .orderBy(asc(productRelations.sort));
      const pickedFor = async (kind: 'related' | 'complete_set') => {
        const ids = picks.filter((r) => r.kind === kind).map((r) => r.id);
        if (!ids.length) return null;
        const live = new Set(
          await findIds([inArray(products.id, ids)], [asc(products.id)], ids.length),
        );
        return ids.filter((id) => live.has(id));
      };
      const [pickedRelated, pickedSet] = await Promise.all([
        pickedFor('related'),
        pickedFor('complete_set'),
      ]);
      const relatedIds =
        pickedRelated ??
        (await findIds(
          [eq(products.categoryId, p.categoryId), ne(products.id, p.id)],
          [desc(products.isFeatured), desc(products.createdAt)],
          4,
        ));
      const setIds =
        pickedSet ??
        (p.tags.length > 0
          ? await findIds(
              [
                arrayOverlaps(products.tags, p.tags),
                ne(products.categoryId, p.categoryId),
                ne(products.id, p.id),
                gt(va.totalStock, 0),
              ],
              [desc(products.isFeatured), asc(va.minPrice)],
              2,
            )
          : []);
      const [related, completeTheSet, imageAlts] = await Promise.all([
        hydrate(relatedIds),
        hydrate(setIds),
        photoDescriptions(db, p.images),
      ]);

      return {
        ...summary,
        description: p.description,
        shortDescription: p.shortDescription,
        details: p.details,
        brand: p.brand,
        specs: p.specs,
        imageAlts,
        category: row.category,
        personalisation: p.personalisation,
        isBoxEligible: p.isBoxEligible,
        videos: p.videos,
        seoTitle: p.seoTitle,
        seoDescription: p.seoDescription,
        variants: vs.map((v) => ({
          id: v.id,
          name: v.name,
          sku: v.sku,
          price: v.price,
          mrp: v.mrp,
          stock: v.stock,
          swatchHex: v.swatchHex,
          imageIndex: v.imageIndex,
        })),
        related,
        completeTheSet,
      };
    },

    async suggest(query: string): Promise<SearchSuggestionsResponse> {
      const q = query.trim().toLowerCase();
      const pattern = likePattern(q);
      const productRows = await db
        .select({
          slug: products.slug,
          name: products.name,
          images: products.images,
          price: va.minPrice,
        })
        .from(products)
        .innerJoin(categories, eq(categories.id, products.categoryId))
        .innerJoin(va, eq(va.productId, products.id))
        .where(and(...visible, ilike(products.searchText, pattern)))
        // Names that start with the query first, then the rest alphabetically.
        .orderBy(
          sql`case when lower(${products.name}) like ${`${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`} then 0 else 1 end`,
          asc(products.name),
        )
        .limit(5);
      const categoryRows = await db
        .select({ slug: categories.slug, name: categories.name })
        .from(categories)
        .where(and(eq(categories.isVisible, true), ilike(categories.name, pattern)))
        .orderBy(asc(categories.sort))
        .limit(3);
      return {
        products: productRows.map((p) => ({
          slug: p.slug,
          name: p.name,
          price: p.price,
          image: p.images[0] ?? null,
        })),
        categories: categoryRows,
      };
    },

    /** Visible products for the given IDs, in the order given; unknown or hidden IDs are skipped. */
    async productsByIds(ids: readonly string[]): Promise<ProductSummary[]> {
      if (ids.length === 0) return [];
      const found = new Set(
        await findIds([inArray(products.id, [...ids])], [asc(products.createdAt)], ids.length),
      );
      return hydrate(ids.filter((id) => found.has(id)));
    },

    async variantsByIds(ids: readonly string[]): Promise<BagVariant[]> {
      if (ids.length === 0) return [];
      const rows = await db
        .select({ variant: variants, product: products, categoryVisible: categories.isVisible })
        .from(variants)
        .innerJoin(products, eq(products.id, variants.productId))
        .innerJoin(categories, eq(categories.id, products.categoryId))
        .where(inArray(variants.id, [...ids]));
      return rows.map(({ variant: v, product: p, categoryVisible }) => ({
        variantId: v.id,
        productId: p.id,
        productSlug: p.slug,
        productName: p.name,
        variantName: v.name,
        price: v.price,
        mrp: v.mrp,
        stock: v.stock,
        image: p.images[v.imageIndex ?? 0] ?? p.images[0] ?? null,
        isActive: v.isActive && p.status === 'active' && categoryVisible,
        personalisation: p.personalisation,
      }));
    },
  };
}

export type CatalogService = ReturnType<typeof createCatalogService>;
