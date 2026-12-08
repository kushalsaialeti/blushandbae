/**
 * Page sections (content studio, Phase 5): testimonials come from approved reviews only, and a
 * home page stored in the old shape is served in the new one.
 */
import {
  DEFAULT_CONTENT,
  newSection,
  type AdminCollection,
  type CollectionDetail,
  type SiteContent,
  type Testimonial,
} from '@bb/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cmsDocuments, cmsRevisions, collections, products, reviews } from '../src/db/schema';
import { client, createTestApi, errorOf, TEST_OWNER, type TestApi } from './helpers';

let api: TestApi;

beforeAll(async () => {
  api = await createTestApi();
});
afterAll(async () => {
  await api.close();
});

describe('testimonials', () => {
  it('shows approved reviews with enough stars, newest first, first names only', async () => {
    const [p, q] = await api.db.select().from(products).orderBy(products.slug).limit(2);
    if (!p || !q) throw new Error('no products seeded');
    const at = (d: string) => new Date(`2026-12-0${d}T10:00:00Z`);
    await api.db.insert(reviews).values([
      {
        productId: p.id,
        rating: 5,
        title: 'so pretty',
        body: 'Wore it all week.',
        status: 'approved',
        createdAt: at('2'),
      },
      {
        productId: p.id,
        rating: 4,
        title: 'lovely',
        body: 'Nice gift.',
        status: 'approved',
        createdAt: at('3'),
      },
      {
        productId: p.id,
        rating: 3,
        title: 'okay',
        body: 'Fine.',
        status: 'approved',
        createdAt: at('4'),
      },
      {
        productId: p.id,
        rating: 5,
        title: 'waiting',
        body: 'Pending.',
        status: 'pending',
        createdAt: at('5'),
      },
      {
        productId: q.id,
        rating: 5,
        title: 'hidden product',
        body: 'Archived.',
        status: 'approved',
        createdAt: at('6'),
      },
    ]);
    await api.db.update(products).set({ status: 'archived' }).where(eq(products.id, q.id));

    const res = await request(api.app).get('/api/catalog/testimonials?minRating=4&limit=6');
    expect(res.status).toBe(200);
    const list = (res.body as { testimonials: Testimonial[] }).testimonials;
    expect(list.map((t) => t.title)).toEqual(['lovely', 'so pretty']);
    expect(list[0]).toMatchObject({ author: 'verified buyer', product: { slug: p.slug } });

    const five = (await request(api.app).get('/api/catalog/testimonials?minRating=5')).body as {
      testimonials: Testimonial[];
    };
    expect(five.testimonials.map((t) => t.title)).toEqual(['so pretty']);
    expect((await request(api.app).get('/api/catalog/testimonials?minRating=2')).status).toBe(400);
  });
});

describe('stored home pages', () => {
  it('serves a page published in the old shape as sections', async () => {
    const byType = Object.fromEntries(DEFAULT_CONTENT.home.sections.map((s) => [s.type, s.props]));
    const old = {
      ...byType,
      hero: { ...byType.hero, script: 'adores' },
      sections: DEFAULT_CONTENT.home.sections
        .filter((s) => s.type !== 'hero')
        .map((s) => ({ id: s.type, visible: s.type !== 'look' })),
    };
    const [doc] = await api.db
      .insert(cmsDocuments)
      .values({ key: 'home', schemaVersion: 1, draft: old })
      .returning();
    const [rev] = await api.db
      .insert(cmsRevisions)
      .values({
        documentId: doc?.id ?? '',
        number: 1,
        schemaVersion: 1,
        data: old,
        source: 'publish',
      })
      .returning();
    await api.db
      .update(cmsDocuments)
      .set({ publishedRevisionId: rev?.id ?? null })
      .where(eq(cmsDocuments.key, 'home'));

    const live = ((await request(api.app).get('/api/content')).body as { content: SiteContent })
      .content;
    const hero = live.home.sections[0];
    expect(hero?.type === 'hero' && hero.props.script).toBe('adores');
    expect(live.home.sections.find((s) => s.id === 'look')?.visible).toBe(false);
    expect(live.home.sections).toHaveLength(DEFAULT_CONTENT.home.sections.length);
  });
});

describe('collection landing pages', () => {
  it('saves landing sections, shows only the visible ones, and refuses home-only sections', async () => {
    const owner = client(api.app);
    await owner.post('/api/admin/auth/login', {
      email: TEST_OWNER.email,
      password: TEST_OWNER.password,
    });
    const [col] = await api.db.select().from(collections).limit(1);
    if (!col) throw new Error('no collections seeded');
    const put = (body: object) =>
      owner.agent
        .put(`/api/admin/collections/${col.id}/landing`)
        .set('x-bb-client', 'web')
        .send(body);

    const banner = newSection('splitBanner', 'splitBanner');
    const faq = {
      ...newSection('faq', 'faq'),
      visible: false,
      props: { ...newSection('faq', 'x').props, items: [{ question: 'q?', answer: 'a.' }] },
    };
    const res = await put({ sections: [banner, faq] });
    expect(res.status).toBe(200);
    const saved = (res.body as { collections: AdminCollection[] }).collections.find(
      (c) => c.id === col.id,
    );
    expect(saved?.landing.sections.map((x) => x.id)).toEqual(['splitBanner', 'faq']);

    const pub = await request(api.app).get(`/api/catalog/collections/${col.slug}`);
    const detail = (pub.body as { collection: CollectionDetail }).collection;
    expect(detail.landing.map((x) => x.id)).toEqual(['splitBanner']);

    const hero = await put({ sections: [newSection('hero', 'hero')] });
    expect(hero.status).toBe(400);
    expect(errorOf(hero).code).toBe('validation');
    // Without a signed-in admin, nothing.
    const anon = await request(api.app)
      .put(`/api/admin/collections/${col.id}/landing`)
      .set('x-bb-client', 'web')
      .send({ sections: [] });
    expect(anon.status).toBe(401);
  });
});
