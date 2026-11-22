/**
 * Idempotent seed. Safe to run again: existing rows are kept (owner edits are never overwritten).
 * - core: the super admin, checkout settings, gift boxes, wraps and the HELLOBAE coupon
 * - demo catalogue (optional): categories, 30+ products with variants, collections, bundles
 */
import { DEFAULT_CHECKOUT_SETTINGS } from '@bb/shared';
import { count, eq, inArray } from 'drizzle-orm';
import { hashPassword } from '../lib/auth';
import type { Db } from './client';
import {
  bundles,
  categories,
  collectionProducts,
  collections,
  coupons,
  giftBoxes,
  giftWraps,
  products,
  settings,
  users,
  variants,
} from './schema';
import {
  seedCategories,
  seedCollections,
  seedCoupons,
  seedGiftBoxes,
  seedGiftWraps,
  seedProducts,
} from './seed-data';

export interface SeedOptions {
  superAdmin?: { email: string; password: string; name?: string } | undefined;
  /** Insert the sample catalogue (dev, tests, demos). */
  demoCatalog: boolean;
  now?: Date;
}

export interface SeedResult {
  superAdmin: 'created' | 'exists' | 'skipped';
  categories: number;
  products: number;
  variants: number;
  collections: number;
}

export class SeedError extends Error {}

export function searchTextFor(name: string, tags: readonly string[], category: string): string {
  return [name, ...tags, category].join(' ').toLowerCase();
}

export async function seedDatabase(db: Db, options: SeedOptions): Promise<SeedResult> {
  const now = options.now ?? new Date();
  const passwordHash = options.superAdmin ? await hashPassword(options.superAdmin.password) : null;

  const superAdmin = await db.transaction(async (tx) => {
    // ---------- core ----------
    await tx
      .insert(settings)
      .values({ id: 1, checkout: DEFAULT_CHECKOUT_SETTINGS })
      .onConflictDoNothing();

    const [boxes] = await tx.select({ n: count() }).from(giftBoxes);
    if (!boxes?.n) await tx.insert(giftBoxes).values(seedGiftBoxes);
    const [wraps] = await tx.select({ n: count() }).from(giftWraps);
    if (!wraps?.n) await tx.insert(giftWraps).values(seedGiftWraps);

    await tx.insert(coupons).values(seedCoupons).onConflictDoNothing({ target: coupons.code });

    let admin: SeedResult['superAdmin'] = 'skipped';
    if (options.superAdmin && passwordHash) {
      const email = options.superAdmin.email.trim().toLowerCase();
      const [owner] = await tx
        .select({ id: users.id, email: users.email })
        .from(users)
        .where(eq(users.role, 'super_admin'))
        .limit(1);
      if (owner) {
        admin = 'exists';
      } else {
        const [taken] = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, email))
          .limit(1);
        if (taken) {
          throw new SeedError(
            `${email} already belongs to another account; use a different SUPER_ADMIN_EMAIL.`,
          );
        }
        await tx.insert(users).values({
          email,
          name: options.superAdmin.name ?? 'owner',
          passwordHash,
          role: 'super_admin',
          permissions: [],
        });
        admin = 'created';
      }
    }

    // ---------- demo catalogue ----------
    if (options.demoCatalog) {
      await tx
        .insert(categories)
        .values(seedCategories.map((c, i) => ({ slug: c.slug, name: c.name, sort: i })))
        .onConflictDoNothing({ target: categories.slug });
      const cats = await tx
        .select({ id: categories.id, slug: categories.slug, name: categories.name })
        .from(categories)
        .where(
          inArray(
            categories.slug,
            seedCategories.map((c) => c.slug),
          ),
        );
      const catBySlug = new Map(cats.map((c) => [c.slug, c]));

      await tx
        .insert(products)
        .values(
          seedProducts.map((p, i) => {
            const cat = catBySlug.get(p.category);
            if (!cat) throw new SeedError(`unknown category ${p.category} for ${p.slug}`);
            return {
              slug: p.slug,
              name: p.name,
              description: p.description,
              details: p.details,
              categoryId: cat.id,
              tags: p.tags,
              status: 'active' as const,
              isNew: p.isNew ?? false,
              isFeatured: p.isFeatured ?? false,
              isBoxEligible: p.giftItem !== undefined,
              giftItemCategory: p.giftItem ?? null,
              personalisation: p.personalisation ?? null,
              searchText: searchTextFor(p.name, p.tags, cat.name),
              // Earlier entries count as newer, so "newest" follows the list order.
              createdAt: new Date(now.getTime() - i * 60_000),
            };
          }),
        )
        .onConflictDoNothing({ target: products.slug });

      const prods = await tx
        .select({ id: products.id, slug: products.slug })
        .from(products)
        .where(
          inArray(
            products.slug,
            seedProducts.map((p) => p.slug),
          ),
        );
      const productBySlug = new Map(prods.map((p) => [p.slug, p.id]));
      const pid = (slug: string): string => {
        const id = productBySlug.get(slug);
        if (!id) throw new SeedError(`product ${slug} missing after insert`);
        return id;
      };

      await tx
        .insert(variants)
        .values(
          seedProducts.flatMap((p) =>
            p.variants.map((v, sort) => ({
              productId: pid(p.slug),
              sku: v.sku,
              name: v.name,
              price: v.price,
              mrp: v.mrp,
              stock: v.stock,
              swatchHex: v.swatchHex ?? null,
              sort,
            })),
          ),
        )
        .onConflictDoNothing({ target: variants.sku });

      const bundleRows = seedProducts.flatMap((p) =>
        p.bundle
          ? [{ productId: pid(p.slug), occasions: p.bundle.occasions, inside: p.bundle.inside }]
          : [],
      );
      if (bundleRows.length) {
        await tx
          .insert(bundles)
          .values(bundleRows)
          .onConflictDoNothing({ target: bundles.productId });
      }

      await tx
        .insert(collections)
        .values(
          seedCollections.map((c, i) => ({
            slug: c.slug,
            title: c.title,
            story: c.story,
            sort: i,
          })),
        )
        .onConflictDoNothing({ target: collections.slug });
      const cols = await tx
        .select({ id: collections.id, slug: collections.slug })
        .from(collections)
        .where(
          inArray(
            collections.slug,
            seedCollections.map((c) => c.slug),
          ),
        );
      const colBySlug = new Map(cols.map((c) => [c.slug, c.id]));
      const links = seedCollections.flatMap((c) =>
        c.products.map((slug, sort) => {
          const collectionId = colBySlug.get(c.slug);
          if (!collectionId) throw new SeedError(`collection ${c.slug} missing`);
          return { collectionId, productId: pid(slug), sort };
        }),
      );
      await tx.insert(collectionProducts).values(links).onConflictDoNothing();
    }

    return admin;
  });

  const [cats] = await db.select({ n: count() }).from(categories);
  const [prods] = await db.select({ n: count() }).from(products);
  const [vars] = await db.select({ n: count() }).from(variants);
  const [cols] = await db.select({ n: count() }).from(collections);
  return {
    superAdmin,
    categories: cats?.n ?? 0,
    products: prods?.n ?? 0,
    variants: vars?.n ?? 0,
    collections: cols?.n ?? 0,
  };
}
