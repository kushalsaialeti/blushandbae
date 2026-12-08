/**
 * Catalogue management (content studio, Phase 4): new product fields and hand-picked related
 * products, the completeness score, duplicate, quick edits, list filters, bulk actions, the CSV of
 * prices and stock, sub-categories, and rule-based collections with show windows.
 */
import {
  parseCsv,
  type AdminCategory,
  type AdminCollection,
  type AdminProduct,
  type AdminProductRow,
  type BulkOutcome,
  type CategorySummary,
  type CollectionSummary,
  type ImportResult,
  type Paged,
  type ProductDetail,
  type ProductListResponse,
} from '@bb/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { categories, mediaAssets } from '../src/db/schema';
import { client, createTestApi, errorOf, TEST_OWNER, type TestApi } from './helpers';

let api: TestApi;
let owner: ReturnType<typeof client>;
let hair = '';
let clock = new Date('2026-12-08T10:00:00Z');

beforeAll(async () => {
  api = await createTestApi({ now: () => clock });
  owner = client(api.app);
  await owner.post('/api/admin/auth/login', {
    email: TEST_OWNER.email,
    password: TEST_OWNER.password,
  });
  const [c] = await api.db.select().from(categories).where(eq(categories.slug, 'hair'));
  hair = c?.id ?? '';
});
afterAll(async () => {
  await api.close();
});

type Client = ReturnType<typeof client>;
const put = (c: Client, url: string, body: object) =>
  c.agent.put(url).set('x-bb-client', 'web').send(body);
const patch = (c: Client, url: string, body: object) =>
  c.agent.patch(url).set('x-bb-client', 'web').send(body);
const del = (c: Client, url: string) => c.agent.delete(url).set('x-bb-client', 'web');
const pub = (url: string) => request(api.app).get(url);

const IMG = 'https://res.cloudinary.com/demo/image/upload/v1/blushandbae/products/cat-bow.jpg';

const form = (slug: string, extra: Record<string, unknown> = {}) => ({
  name: `Cat ${slug}`,
  slug,
  description: 'A test product.',
  categoryId: hair,
  tags: ['hair'],
  status: 'active',
  variants: [
    { name: 'one', sku: `CAT-${slug.toUpperCase()}`, price: 299_00, mrp: 349_00, stock: 3 },
  ],
  ...extra,
});

async function create(slug: string, extra: Record<string, unknown> = {}) {
  const res = await owner.post('/api/admin/products', form(slug, extra));
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return (res.body as { product: AdminProduct }).product;
}

const list = async (query: string) =>
  (await owner.get(`/api/admin/products?${query}`)).body as Paged<AdminProductRow>;

let seq = 0;
async function member(permissions: string[]) {
  seq += 1;
  const email = `cat${String(seq)}@example.com`;
  expect(
    (
      await owner.post('/api/admin/team', {
        name: 'cat helper',
        email,
        password: 'team-password-12',
        permissions,
      })
    ).status,
  ).toBe(201);
  const c = client(api.app);
  await c.post('/api/admin/auth/login', { email, password: 'team-password-12' });
  return c;
}

describe('product details', () => {
  it('saves the new fields and hand-picked products, and the shop shows them', async () => {
    const a = await create('cat-pick-a');
    const b = await create('cat-pick-b');
    const main = await create('cat-main', {
      shortDescription: 'A satin bow for every day.',
      brand: '',
      specs: [
        { label: 'material', value: 'satin' },
        { label: 'size', value: '12 cm' },
      ],
      relations: { related: [b.id, a.id], complete_set: [a.id] },
    });
    expect(main).toMatchObject({
      shortDescription: 'A satin bow for every day.',
      brand: null,
      relations: { related: [b.id, a.id], complete_set: [a.id] },
    });
    const detail = (await pub('/api/catalog/products/cat-main')).body as { product: ProductDetail };
    expect(detail.product.specs).toEqual([
      { label: 'material', value: 'satin' },
      { label: 'size', value: '12 cm' },
    ]);
    expect(detail.product.related.map((p) => p.slug)).toEqual(['cat-pick-b', 'cat-pick-a']);
    expect(detail.product.completeTheSet.map((p) => p.slug)).toEqual(['cat-pick-a']);

    // A picked product that leaves the shop drops out; it can't pick itself.
    await del(owner, `/api/admin/products/${b.id}`);
    const after = (await pub('/api/catalog/products/cat-main')).body as { product: ProductDetail };
    expect(after.product.related.map((p) => p.slug)).toEqual(['cat-pick-a']);
    const self = await put(owner, `/api/admin/products/${main.id}`, {
      ...form('cat-main'),
      variants: main.variants,
      relations: { related: [main.id], complete_set: [] },
    });
    expect(self.status).toBe(400);
    const tooMany = await owner.post(
      '/api/admin/products',
      form('cat-too-many', { relations: { related: [], complete_set: [a.id, b.id, main.id] } }),
    );
    expect(tooMany.status).toBe(400);
  });

  it('scores completeness, and the incomplete filter agrees', async () => {
    const bare = await create('cat-bare', { description: '' });
    expect(bare.completeness.score).toBe(17);
    expect(bare.completeness.missing).toEqual([
      'photo',
      'photoText',
      'description',
      'shortDescription',
      'seo',
    ]);
    await api.db.insert(mediaAssets).values({
      url: IMG,
      publicId: 'blushandbae/products/cat-bow',
      kind: 'image',
      folder: 'products',
      alt: 'a pink satin bow',
      source: 'found',
    });
    const full = await create('cat-full', {
      description: 'A soft satin bow, hand-tied, on a sturdy clip that holds all day.',
      shortDescription: 'Hand-tied satin bow.',
      seoTitle: 'Satin bow clip',
      seoDescription: 'A hand-tied satin bow clip.',
      images: [`${IMG}#fp=20,30`],
    });
    expect(full.completeness).toEqual({ score: 100, missing: [] });
    const incomplete = await list('completeness=incomplete&limit=50&q=cat-');
    expect(incomplete.items.map((i) => i.slug)).toContain('cat-bare');
    expect(incomplete.items.map((i) => i.slug)).not.toContain('cat-full');
    expect((await list('completeness=complete&q=cat-full')).items[0]?.completeness).toBe(100);
    // The shop gets each photo's description for its alt text.
    const detail = (await pub('/api/catalog/products/cat-full')).body as { product: ProductDetail };
    expect(detail.product.imageAlts).toEqual(['a pink satin bow']);
  });
});

describe('product tools', () => {
  it('duplicates a product as a draft with new SKUs and no stock', async () => {
    const src = await create('cat-dup');
    const res = await owner.post(`/api/admin/products/${src.id}/duplicate`);
    expect(res.status).toBe(201);
    const copy = (res.body as { product: AdminProduct }).product;
    expect(copy).toMatchObject({
      name: 'Cat cat-dup (copy)',
      slug: 'cat-dup-copy',
      status: 'draft',
    });
    expect(copy.variants.map((v) => [v.sku, v.stock])).toEqual([['CAT-CAT-DUP-C', 0]]);
    const again = (await owner.post(`/api/admin/products/${src.id}/duplicate`)).body as {
      product: AdminProduct;
    };
    expect(again.product.slug).toBe('cat-dup-copy-2');
    expect(again.product.variants[0]?.sku).toBe('CAT-CAT-DUP-C2');
  });

  it('quick-edits prices, stock and status, within the admin’s permissions', async () => {
    const p = await create('cat-quick', { status: 'draft' });
    const v = p.variants[0];
    const res = await patch(owner, `/api/admin/products/${p.id}/quick`, {
      status: 'active',
      variants: [{ id: v?.id, price: 249_00, mrp: 349_00, stock: 9 }],
    });
    expect(res.status).toBe(200);
    expect((res.body as { product: AdminProduct }).product).toMatchObject({
      status: 'active',
      variants: [{ price: 249_00, stock: 9 }],
    });
    const bad = await patch(owner, `/api/admin/products/${p.id}/quick`, {
      variants: [{ id: v?.id, price: 400_00, mrp: 349_00, stock: 1 }],
    });
    expect(bad.status).toBe(400);
    const other = await create('cat-quick-other');
    const foreign = await patch(owner, `/api/admin/products/${p.id}/quick`, {
      variants: [{ id: other.variants[0]?.id, price: 100_00, mrp: 100_00, stock: 1 }],
    });
    expect(foreign.status).toBe(400);

    const editor = await member(['products']);
    const refused = await patch(editor, `/api/admin/products/${other.id}/quick`, {
      status: 'archived',
    });
    expect(refused.status).toBe(403);
    expect(errorOf(refused).code).toBe('needs_permission');
  });

  it('filters and sorts the admin list', async () => {
    const out = await create('cat-out', {
      tags: ['hair', 'cat-filter'],
      variants: [{ name: 'one', sku: 'CAT-OUT', price: 999_00, mrp: 999_00, stock: 0 }],
    });
    expect((await list('stock=out&q=cat-out')).items.map((i) => i.id)).toEqual([out.id]);
    expect((await list('tag=cat-filter')).items.map((i) => i.id)).toEqual([out.id]);
    expect(
      (await list('minPrice=900_00'.replace('_', '') + '&q=cat-')).items.map((i) => i.id),
    ).toEqual([out.id]);
    const updated = await list('sort=updated&limit=1');
    expect(updated.items[0]?.id).toBe(out.id);
    expect((await owner.get('/api/admin/products?sort=nope')).status).toBe(400);
  });

  it('previews bulk changes, then applies them; refused items stay as they were', async () => {
    const one = await create('cat-bulk-1', { status: 'draft' });
    const two = await create('cat-bulk-2', { status: 'draft', tags: ['hair', 'sale'] });
    const preview = await owner.post('/api/admin/products/bulk', {
      ids: [one.id, two.id],
      action: 'add-tag',
      value: 'Sale',
    });
    expect(preview.status).toBe(200);
    expect(preview.body).toMatchObject({
      applied: false,
      outcomes: [
        { id: one.id, result: 'change' },
        { id: two.id, result: 'same' },
      ],
    });
    expect((await list('tag=sale&q=cat-bulk')).total).toBe(1);
    const applied = await owner.post('/api/admin/products/bulk', {
      ids: [one.id, two.id],
      action: 'add-tag',
      value: 'sale',
      dryRun: false,
    });
    expect(applied.body).toMatchObject({ applied: true });
    expect((await list('tag=sale&q=cat-bulk')).total).toBe(2);

    const editor = await member(['products']);
    const publish = await editor.post('/api/admin/products/bulk', {
      ids: [one.id],
      action: 'publish',
      dryRun: false,
    });
    const outcome = (publish.body as { outcomes: BulkOutcome[] }).outcomes[0];
    expect(outcome?.result).toBe('refused');
    expect((await list('status=draft&q=cat-bulk-1')).total).toBe(1);

    expect(
      (await owner.post('/api/admin/products/bulk', { ids: [one.id], action: 'set-category' }))
        .status,
    ).toBe(400);
  });

  it('exports prices and stock as CSV, previews an import and applies it only when clean', async () => {
    await create('cat-csv', {
      variants: [{ name: '=risky', sku: 'CAT-CSV', price: 199_00, mrp: 249_00, stock: 4 }],
    });
    const res = await owner.get('/api/admin/products/export.csv');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    const rows = parseCsv(res.text);
    expect(rows[0]).toEqual([
      'sku',
      'product',
      'option',
      'status',
      'category',
      'price',
      'mrp',
      'stock',
      'active',
    ]);
    const row = rows.find((r) => r[0] === 'CAT-CSV');
    // A cell that looks like a formula is defused.
    expect(row).toEqual([
      'CAT-CSV',
      'Cat cat-csv',
      "'=risky",
      'active',
      'hair',
      '199.00',
      '249.00',
      '4',
      'yes',
    ]);

    const csv = 'sku,price,mrp,stock\ncat-csv,"1,99.50",249,10\nNOPE-1,10,10,1\nCAT-OUT,abc,,\n';
    const check = (await owner.post('/api/admin/products/import', { csv })).body as ImportResult;
    expect(check.applied).toBe(false);
    expect(check.changed).toEqual([
      expect.objectContaining({
        sku: 'CAT-CSV',
        changes: [
          { field: 'price', from: '199.00', to: '199.50' },
          { field: 'stock', from: '4', to: '10' },
        ],
      }),
    ]);
    expect(check.errors.map((e) => e.line)).toEqual([3, 4]);
    // Errors block the whole file.
    const refused = (await owner.post('/api/admin/products/import', { csv, commit: true }))
      .body as ImportResult;
    expect(refused.applied).toBe(false);

    const clean = (
      await owner.post('/api/admin/products/import', {
        csv: 'sku,price,stock,active\nCAT-CSV,189,7,no\n',
        commit: true,
      })
    ).body as ImportResult;
    expect(clean.applied).toBe(true);
    const after = (await list('q=cat-csv')).items[0];
    expect(after?.variantCount).toBe(0);
    expect(
      ((await owner.post('/api/admin/products/import', { csv: 'name\nx\n' })).body as ImportResult)
        .errors[0]?.message,
    ).toContain('sku');
  });
});

describe('sub-categories', () => {
  let cats: AdminCategory[] = [];
  const reload = async () => {
    cats = ((await owner.get('/api/admin/categories')).body as { categories: AdminCategory[] })
      .categories;
  };
  const save = (body: object, id?: string) =>
    id
      ? put(owner, `/api/admin/categories/${id}`, body)
      : owner.post('/api/admin/categories', body);

  it('nests one level deep, and a parent shows its sub-categories’ products', async () => {
    const made = await save({
      name: 'clips',
      slug: 'clips',
      parentId: hair,
      icon: 'sparkles',
      description: 'Claw clips and snap clips.',
    });
    expect(made.status).toBe(201);
    await reload();
    const clips = cats.find((c) => c.slug === 'clips');
    expect(clips).toMatchObject({ parentId: hair, icon: 'sparkles' });

    const deeper = await save({ name: 'tiny clips', slug: 'tiny-clips', parentId: clips?.id });
    expect(deeper.status).toBe(400);
    // Hair has a sub-category, so it can't go under another category.
    const otherTop = cats.find((c) => c.parentId === null && c.id !== hair);
    const moveHair = await save({ name: 'hair', slug: 'hair', parentId: otherTop?.id }, hair);
    expect(moveHair.status).toBe(400);
    expect((await save({ name: 'bad', slug: 'bad-icon', icon: 'skull' })).status).toBe(400);

    await create('cat-in-clips', { categoryId: clips?.id });
    const pubCats = (await pub('/api/catalog/categories')).body as {
      categories: CategorySummary[];
    };
    const pubHair = pubCats.categories.find((c) => c.slug === 'hair');
    const pubClips = pubCats.categories.find((c) => c.slug === 'clips');
    expect(pubClips?.productCount).toBe(1);
    expect(pubHair?.productCount).toBeGreaterThan(pubClips?.productCount ?? 0);
    const hairList = (await pub('/api/catalog/products?category=hair&limit=50'))
      .body as ProductListResponse;
    expect(hairList.items.map((p) => p.slug)).toContain('cat-in-clips');

    // A parent with sub-categories can't be deleted.
    const refused = await del(owner, `/api/admin/categories/${hair}`);
    expect(refused.status).toBe(409);
  });

  it('reorders the whole list', async () => {
    await reload();
    const ids = cats.map((c) => c.id).reverse();
    const res = await put(owner, '/api/admin/categories/order', { ids });
    expect(res.status).toBe(200);
    expect((res.body as { categories: AdminCategory[] }).categories.map((c) => c.id)).toEqual(ids);
    const stale = await put(owner, '/api/admin/categories/order', { ids: ids.slice(1) });
    expect(stale.status).toBe(409);
  });
});

describe('collections', () => {
  const save = (body: object, id?: string) =>
    id
      ? put(owner, `/api/admin/collections/${id}`, body)
      : owner.post('/api/admin/collections', body);
  const allCols = async () =>
    ((await owner.get('/api/admin/collections')).body as { collections: AdminCollection[] })
      .collections;

  it('fills a rule collection with whatever matches, in the order chosen', async () => {
    const rules = { tags: ['sale'], sort: 'price_asc', minPrice: null, maxPrice: null };
    const preview = await owner.post('/api/admin/collections/preview', rules);
    expect(preview.status).toBe(200);
    // cat-bulk-1 and -2 are drafts: only live products count.
    expect((preview.body as { total: number }).total).toBe(0);
    await owner.post('/api/admin/products/bulk', {
      ids: (await list('q=cat-bulk')).items.map((i) => i.id),
      action: 'publish',
      dryRun: false,
    });
    const res = await save({ title: 'on sale', slug: 'cat-on-sale', kind: 'rule', rules });
    expect(res.status).toBe(201);
    const col = (await allCols()).find((c) => c.slug === 'cat-on-sale');
    expect(col).toMatchObject({ kind: 'rule', productCount: 2, showing: true, productIds: [] });

    const detail = (await pub('/api/catalog/collections/cat-on-sale')).body as {
      collection: { products: { slug: string }[] };
    };
    expect(detail.collection.products.map((p) => p.slug).sort()).toEqual([
      'cat-bulk-1',
      'cat-bulk-2',
    ]);
    const filtered = (await pub('/api/catalog/products?collection=cat-on-sale'))
      .body as ProductListResponse;
    expect(filtered.total).toBe(2);

    expect((await save({ title: 'empty rules', slug: 'cat-empty', kind: 'rule' })).status).toBe(
      400,
    );
    expect(
      (await save({ title: 'no conditions', slug: 'cat-none', kind: 'rule', rules: { tags: [] } }))
        .status,
    ).toBe(400);
  });

  it('shows a collection only inside its dates', async () => {
    const res = await save({
      title: 'diwali edit',
      slug: 'cat-diwali',
      startsAt: '2026-12-10T00:00:00+05:30',
      endsAt: '2026-12-20T00:00:00+05:30',
    });
    expect(res.status).toBe(201);
    const slugs = async () =>
      (
        (await pub('/api/catalog/collections')).body as { collections: CollectionSummary[] }
      ).collections.map((c) => c.slug);
    expect(await slugs()).not.toContain('cat-diwali');
    expect((await pub('/api/catalog/collections/cat-diwali')).status).toBe(404);
    expect((await allCols()).find((c) => c.slug === 'cat-diwali')?.showing).toBe(false);

    clock = new Date('2026-12-12T10:00:00Z');
    expect(await slugs()).toContain('cat-diwali');
    clock = new Date('2026-12-21T10:00:00Z');
    expect(await slugs()).not.toContain('cat-diwali');
    clock = new Date('2026-12-08T10:00:00Z');

    const backwards = await save({
      title: 'backwards',
      slug: 'cat-backwards',
      startsAt: '2026-12-20T00:00:00Z',
      endsAt: '2026-12-10T00:00:00Z',
    });
    expect(backwards.status).toBe(400);
  });
});
