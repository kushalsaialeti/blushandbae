/**
 * The media library: uploads are registered only after Cloudinary vouches for them; links already
 * used on the shop join the library; usage, search and filters; delete is refused while a file is
 * used; replace and focal point rewrite every use (content only in drafts); and permissions.
 */
import {
  DEFAULT_CONTENT,
  type AdminMediaAsset,
  type AdminMediaList,
  type MediaUse,
} from '@bb/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { categories, cmsDocuments, giftBoxes, products } from '../src/db/schema';
import type { CloudinaryResource, MediaLookup } from '../src/services/media';
import { describeCloudinaryUrl, parseCloudinaryResource } from '../src/services/media';
import { client, createTestApi, errorOf, TEST_OWNER, type TestApi } from './helpers';

const CLOUD = 'bbcloud';
const link = (path: string, kind = 'image') =>
  `https://res.cloudinary.com/${CLOUD}/${kind}/upload/v1712345678/blushandbae/${path}`;

/** What "Cloudinary" holds in these tests. */
const uploaded = new Map<string, CloudinaryResource>();
const lookup: MediaLookup = (kind, publicId) => {
  const hit = uploaded.get(`${kind}:${publicId}`);
  return Promise.resolve(hit ?? null);
};
function upload(publicId: string, ext = 'jpg', kind: 'image' | 'video' = 'image') {
  const url = link(`${publicId.replace(/^blushandbae\//, '')}.${ext}`, kind);
  uploaded.set(`${kind}:${publicId}`, {
    url,
    format: ext,
    bytes: 123_456,
    width: 1600,
    height: 2000,
  });
  return url;
}

let api: TestApi;
let owner: ReturnType<typeof client>;
beforeAll(async () => {
  api = await createTestApi({
    mediaLookup: lookup,
    env: { CLOUDINARY_CLOUD_NAME: CLOUD, CLOUDINARY_API_KEY: 'k', CLOUDINARY_API_SECRET: 's' },
  });
  owner = client(api.app);
  await owner.post('/api/admin/auth/login', {
    email: TEST_OWNER.email,
    password: TEST_OWNER.password,
  });
});
afterAll(async () => {
  await api.close();
});

type Client = ReturnType<typeof client>;
const patch = (c: Client, url: string, body: object) =>
  c.agent.patch(url).set('x-bb-client', 'web').send(body);
const del = (c: Client, url: string) => c.agent.delete(url).set('x-bb-client', 'web');

async function register(c: Client, publicId: string, name = '') {
  return c.post('/api/admin/media', { publicId, kind: 'image', name });
}
const assetOf = (res: { body: unknown }) => (res.body as { asset: AdminMediaAsset }).asset;
const list = async (c: Client, query = '') =>
  (await c.get(`/api/admin/media${query}`)).body as AdminMediaList;

let seq = 0;
async function teamMember(permissions: string[]) {
  seq += 1;
  const email = `media-${String(seq)}@example.com`;
  const res = await owner.post('/api/admin/team', {
    name: 'media helper',
    email,
    password: 'team-password-12',
    permissions,
  });
  expect(res.status).toBe(201);
  const c = client(api.app);
  await c.post('/api/admin/auth/login', { email, password: 'team-password-12' });
  return c;
}

/** The seeded product these tests put photos on (the same one every time). */
async function firstProduct() {
  const [p] = await api.db.select().from(products).orderBy(products.slug).limit(1);
  if (!p) throw new Error('no seeded product');
  return p;
}

describe('reading Cloudinary links', () => {
  it('finds the public id and folder behind transformations and versions', () => {
    expect(
      describeCloudinaryUrl(
        `https://res.cloudinary.com/x/image/upload/c_fill,w_200/v123/blushandbae/products/bow%20one.jpg#fp=20,30`,
      ),
    ).toEqual({
      kind: 'image',
      publicId: 'blushandbae/products/bow one',
      folder: 'products',
      format: 'jpg',
    });
    expect(describeCloudinaryUrl('https://example.com/a.jpg')).toBeNull();
    expect(parseCloudinaryResource({ secure_url: 'https://x', bytes: 10.4, width: 'no' })).toEqual({
      url: 'https://x',
      format: null,
      bytes: 10,
      width: null,
      height: null,
    });
    expect(parseCloudinaryResource({ nope: true })).toBeNull();
  });
});

describe('media library', () => {
  it('registers an upload only after Cloudinary confirms it', async () => {
    const url = upload('blushandbae/library/peony');
    const res = await register(owner, 'blushandbae/library/peony', 'peony.jpg');
    expect(res.status).toBe(201);
    expect(assetOf(res)).toMatchObject({
      url,
      folder: 'library',
      name: 'peony.jpg',
      bytes: 123_456,
      width: 1600,
      source: 'upload',
      uploadedBy: TEST_OWNER.email,
      uses: 0,
    });
    // Registering again (a retry) keeps one row.
    expect((await register(owner, 'blushandbae/library/peony')).status).toBe(201);
    expect((await list(owner, '?q=peony')).total).toBe(1);

    const missing = await register(owner, 'blushandbae/library/never-uploaded');
    expect(missing.status).toBe(400);
    expect(errorOf(missing).code).toBe('not_uploaded');
    expect((await register(owner, 'someone-else/photo')).status).toBe(400);
    expect((await register(owner, 'blushandbae/secret-folder/x')).status).toBe(400);

    // A file Cloudinary says lives on another account is refused.
    uploaded.set('image:blushandbae/library/foreign', {
      url: 'https://res.cloudinary.com/other/image/upload/blushandbae/library/foreign.jpg',
      format: 'jpg',
      bytes: 1,
      width: 1,
      height: 1,
    });
    expect((await register(owner, 'blushandbae/library/foreign')).status).toBe(400);
  });

  it('adds links already used on the shop, and says where each file is used', async () => {
    const product = await firstProduct();
    const photo = link('products/found-bow.jpg');
    await api.db
      .update(products)
      .set({ images: [photo] })
      .where(eq(products.id, product.id));
    const hero = link('content/found-hero.jpg');
    const home = structuredClone(DEFAULT_CONTENT.home);
    const heroSection = home.sections.find((x) => x.type === 'hero');
    if (heroSection?.type === 'hero') heroSection.props.image = hero;
    await api.db.insert(cmsDocuments).values({ key: 'home', schemaVersion: 1, draft: home });
    // Someone else's Cloudinary account never joins the library.
    await api.db
      .update(giftBoxes)
      .set({ image: 'https://res.cloudinary.com/other/image/upload/x.jpg' });

    const used = await list(owner, '?usage=used');
    const byUrl = new Map(used.items.map((a) => [a.url, a]));
    expect(byUrl.get(photo)).toMatchObject({ source: 'found', folder: 'products', uses: 1 });
    expect(byUrl.get(hero)).toMatchObject({ folder: 'content', uses: 1 });
    expect(used.items.some((a) => a.url.includes('/other/'))).toBe(false);
    expect((await list(owner, '?usage=unused')).items.map((a) => a.name)).toContain('peony.jpg');

    const id = byUrl.get(hero)?.id ?? '';
    const detail = (await owner.get(`/api/admin/media/${id}`)).body as { uses: MediaUse[] };
    expect(detail.uses).toEqual([
      {
        area: 'content',
        id: 'home',
        label: expect.any(String) as string,
        detail: 'in the draft (not published)',
        href: '/admin/content/home',
      },
    ]);
  });

  it('searches by name, description and tags, and filters by folder', async () => {
    const peony = (await list(owner, '?q=peony')).items[0];
    expect(peony).toBeDefined();
    const res = await patch(owner, `/api/admin/media/${peony?.id ?? ''}`, {
      alt: 'pink peony on a linen cloth',
      tags: ['Flowers', 'flowers', 'spring'],
    });
    expect(res.status).toBe(200);
    expect(assetOf(res).tags).toEqual(['flowers', 'spring']);
    expect((await list(owner, '?q=linen')).total).toBe(1);
    expect((await list(owner, '?q=spring')).total).toBe(1);
    expect((await list(owner, '?tag=flowers')).total).toBe(1);
    expect((await list(owner, '?folder=content')).items.every((a) => a.folder === 'content')).toBe(
      true,
    );
    expect((await list(owner)).tags).toEqual(['flowers', 'spring']);
    expect((await patch(owner, `/api/admin/media/${peony?.id ?? ''}`, { url: 'x' })).status).toBe(
      400,
    );
  });

  it('refuses to delete a file in use, and hides an unused one until restored', async () => {
    const used = (await list(owner, '?usage=used')).items[0];
    const refused = await del(owner, `/api/admin/media/${used?.id ?? ''}`);
    expect(refused.status).toBe(409);
    expect(errorOf(refused).code).toBe('in_use');

    const peony = (await list(owner, '?q=peony')).items[0];
    const id = peony?.id ?? '';
    expect((await del(owner, `/api/admin/media/${id}`)).status).toBe(200);
    expect((await list(owner, '?q=peony')).total).toBe(0);
    expect((await list(owner, '?q=peony&deleted=true')).total).toBe(1);
    expect((await owner.post(`/api/admin/media/${id}/restore`)).status).toBe(200);
    expect((await list(owner, '?q=peony')).total).toBe(1);
  });

  it('sets a focal point on every use: catalogue now, website content in its draft', async () => {
    const photo = link('products/found-bow.jpg');
    const asset = (await list(owner, '?usage=used')).items.find((a) => a.url === photo);
    const res = await patch(owner, `/api/admin/media/${asset?.id ?? ''}`, {
      focal: { x: 30, y: 70 },
    });
    expect(res.status).toBe(200);
    expect(assetOf(res).url).toBe(`${photo}#fp=30,70`);
    const product = await firstProduct();
    expect(product.images).toEqual([`${photo}#fp=30,70`]);
    // Still one file in use, found by its plain link.
    expect(assetOf(res).uses).toBe(1);

    const hero = link('content/found-hero.jpg');
    const heroAsset = (await list(owner, '?folder=content')).items.find((a) => a.url === hero);
    const [before] = await api.db.select().from(cmsDocuments).where(eq(cmsDocuments.key, 'home'));
    await patch(owner, `/api/admin/media/${heroAsset?.id ?? ''}`, { focal: { x: 50, y: 10 } });
    const [after] = await api.db.select().from(cmsDocuments).where(eq(cmsDocuments.key, 'home'));
    const heroAfter = (after?.draft as typeof DEFAULT_CONTENT.home).sections.find(
      (x) => x.type === 'hero',
    );
    expect(heroAfter?.type === 'hero' && heroAfter.props.image).toBe(`${hero}#fp=50,10`);
    // An editor open on the old draft is told to reload instead of overwriting.
    expect(after?.draftRev).toBe((before?.draftRev ?? 0) + 1);
    // The centre is the same as no focal point.
    const centred = await patch(owner, `/api/admin/media/${heroAsset?.id ?? ''}`, {
      focal: { x: 50, y: 50 },
    });
    expect(assetOf(centred).url).toBe(hero);
  });

  it('replaces a file everywhere it is used and hides the old one', async () => {
    const photo = link('products/found-bow.jpg');
    const [cat] = await api.db.select().from(categories).limit(1);
    await api.db
      .update(categories)
      .set({ heroImage: photo })
      .where(eq(categories.id, cat?.id ?? ''));
    const newUrl = upload('blushandbae/products/better-bow');
    const fresh = assetOf(await register(owner, 'blushandbae/products/better-bow'));
    const old = (await list(owner, '?usage=used')).items.find((a) => a.url.startsWith(photo));

    const res = await owner.post(`/api/admin/media/${old?.id ?? ''}/replace`, { withId: fresh.id });
    expect(res.status).toBe(200);
    expect((res.body as { updated: { catalogue: number } }).updated.catalogue).toBe(2);
    expect((await firstProduct()).images).toEqual([newUrl]);
    const [catAfter] = await api.db
      .select()
      .from(categories)
      .where(eq(categories.id, cat?.id ?? ''));
    expect(catAfter?.heroImage).toBe(newUrl);
    expect(assetOf(res).uses).toBe(2);
    expect((await list(owner, '?deleted=true')).items.map((a) => a.id)).toContain(old?.id);

    // A photo can't be replaced by a video, or by itself.
    upload('blushandbae/products/clip', 'mp4', 'video');
    const clip = assetOf(
      await owner.post('/api/admin/media', {
        publicId: 'blushandbae/products/clip',
        kind: 'video',
      }),
    );
    expect(
      (await owner.post(`/api/admin/media/${fresh.id}/replace`, { withId: clip.id })).status,
    ).toBe(400);
    expect(
      (await owner.post(`/api/admin/media/${fresh.id}/replace`, { withId: fresh.id })).status,
    ).toBe(400);
  });

  it('keeps the library to catalogue and content admins, each within their own areas', async () => {
    const orders = await teamMember(['orders']);
    expect((await orders.get('/api/admin/media')).status).toBe(403);

    const writer = await teamMember(['content']);
    expect((await writer.get('/api/admin/media')).status).toBe(200);
    // Content folder and the shared library, not the catalogue's folders.
    expect((await writer.post('/api/admin/media/sign', { folder: 'content' })).status).toBe(200);
    expect((await writer.post('/api/admin/media/sign', { folder: 'library' })).status).toBe(200);
    const products = await writer.post('/api/admin/media/sign', { folder: 'products' });
    expect(products.status).toBe(403);
    expect(errorOf(products).code).toBe('needs_permission');
    upload('blushandbae/products/sneaky');
    expect((await register(writer, 'blushandbae/products/sneaky')).status).toBe(403);

    // A file a product uses can't be re-pointed by someone who can't edit products.
    const inCatalogue = (await list(writer, '?usage=used')).items.find(
      (a) => a.folder === 'products',
    );
    const refused = await patch(writer, `/api/admin/media/${inCatalogue?.id ?? ''}`, {
      focal: { x: 10, y: 10 },
    });
    expect(refused.status).toBe(403);
    // Describing it is fine.
    expect(
      (await patch(writer, `/api/admin/media/${inCatalogue?.id ?? ''}`, { alt: 'a bow' })).status,
    ).toBe(200);

    const audit = (await owner.get('/api/admin/audit?limit=50')).body as {
      items: { action: string }[];
    };
    expect(audit.items.map((i) => i.action)).toEqual(
      expect.arrayContaining(['media.upload', 'media.update', 'media.delete', 'media.replace']),
    );
  });
});
