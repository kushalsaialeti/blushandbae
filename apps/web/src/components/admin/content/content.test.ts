import {
  CONTENT_SCHEMAS,
  DEFAULT_CONTENT,
  MAX_SECTIONS,
  newSection,
  type AdminContentBlock,
} from '@bb/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { refreshAreasFor } from '@/lib/storefront-refresh';
import { fromIndiaInput, indiaTime, toIndiaInput } from './india-time';
import { needFor } from '@/lib/admin-nav';
import { newRequestId } from '@/lib/request-id';
import { blockState } from './ContentEditor';
import { backupKey, clearBackup, readBackup, writeBackup } from './content-backup';
import { COALESCE_MS, record, recordStep, redo, startHistory, undo } from './draft-history';
import { fieldId, getPath, joinPath, setPath } from './fields';
import {
  duplicateSection,
  firstErrorSection,
  roomFor,
  sectionName,
  sectionsOf,
} from './PageBuilder';
import { newSource } from './SectionEditors';

describe('content editor draft', () => {
  it('reads and writes nested paths without touching the original', () => {
    const home = DEFAULT_CONTENT.home;
    expect(getPath(home, 'sections.0.props.primary.href')).toBe('/shop?sort=newest');
    expect(getPath(home, 'sections.3.props.tiles.3.script')).toBe('glam');
    expect(getPath(home, 'nope.deeper')).toBeUndefined();

    const next = setPath(home, 'sections.3.props.tiles.0.plain', 'soft girl') as typeof home;
    const tiles = (s: typeof home) => {
      const a = s.sections[3];
      return a?.type === 'aesthetics' ? a.props.tiles : [];
    };
    expect(tiles(next)[0]?.plain).toBe('soft girl');
    expect(Array.isArray(next.sections)).toBe(true);
    expect(tiles(next)).toHaveLength(4);
    expect(tiles(home)[0]?.plain).toBe('coquette');
    // Still a valid block.
    expect(CONTENT_SCHEMAS.home.safeParse(next).success).toBe(true);
  });

  it('scopes paths to one section', () => {
    expect(joinPath('sections.2.props', 'heading.script')).toBe('sections.2.props.heading.script');
    expect(joinPath('', 'seo.title')).toBe('seo.title');
    expect(joinPath('sections.2.props', '')).toBe('sections.2.props');
  });

  it('gives every field a stable id for focusing errors', () => {
    expect(fieldId('hero.primary.href')).toBe('content-hero-primary-href');
    expect(fieldId('aesthetics.tiles.2')).toBe('content-aesthetics-tiles-2');
  });

  it('puts the editor behind the content permission', () => {
    expect(needFor('/admin/content')).toBe('content');
    expect(needFor('/admin/content/home')).toBe('content');
  });
});

describe('storefront refresh after admin saves', () => {
  it('refreshes the area a write touched, and nothing for reads or other areas', () => {
    // Publishing refreshes the shop from the API (tracked there); the browser does nothing.
    expect(refreshAreasFor('POST', '/admin/content/home/publish')).toEqual([]);
    expect(refreshAreasFor('POST', '/admin/content/home/schedule')).toEqual([]);
    expect(refreshAreasFor('PUT', '/admin/content/home/draft')).toEqual([]);
    expect(refreshAreasFor('POST', '/admin/content/seo/discard')).toEqual([]);
    expect(refreshAreasFor('POST', '/admin/content/seo/revisions/2/restore')).toEqual([]);
    expect(refreshAreasFor('PUT', '/admin/settings/checkout')).toEqual(['settings']);
    expect(refreshAreasFor('POST', '/admin/coupons')).toEqual(['settings']);
    expect(refreshAreasFor('PUT', '/admin/products/abc')).toEqual(['catalog']);
    expect(refreshAreasFor('DELETE', '/admin/collections/abc')).toEqual(['catalog']);
    expect(refreshAreasFor('GET', '/admin/content')).toEqual([]);
    expect(refreshAreasFor('PATCH', '/admin/orders/abc/status')).toEqual([]);
    expect(refreshAreasFor('POST', '/admin/storefront-refresh')).toEqual([]);
    expect(refreshAreasFor('POST', '/checkout/quote')).toEqual([]);
  });
});

describe('drafts and publishing', () => {
  const block = (over: Partial<AdminContentBlock>): AdminContentBlock => ({
    draft: DEFAULT_CONTENT.seo,
    live: DEFAULT_CONTENT.seo,
    draftRev: 0,
    hasUnpublishedChanges: false,
    draftSaved: null,
    published: null,
    review: null,
    schedules: [],
    refresh: null,
    ...over,
  });

  it('labels a block live, waiting to be published, or untouched', () => {
    expect(blockState(block({})).label).toBe('launch text');
    expect(blockState(block({ hasUnpublishedChanges: true })).label).toBe('unpublished changes');
    expect(
      blockState(block({ published: { at: '2026-12-07T10:00:00Z', by: null, revision: 1 } })),
    ).toEqual({ tone: 'good', label: 'live' });
  });

  it('puts review, failed schedules and a missed shop refresh in the label, most urgent first', () => {
    const review = { state: 'in_review' as const, at: '2026-12-07T10:00:00Z', by: null, note: '' };
    expect(blockState(block({ hasUnpublishedChanges: true, review })).label).toBe(
      'waiting for review',
    );
    expect(blockState(block({ review: { ...review, state: 'changes_requested' } })).label).toBe(
      'changes requested',
    );
    expect(
      blockState(block({ refresh: { state: 'failed', at: review.at, error: 'down' }, review })),
    ).toEqual({ tone: 'bad', label: 'shop not refreshed' });
    const failed = {
      id: 'a',
      runAt: review.at,
      status: 'failed' as const,
      summary: '',
      createdBy: null,
      createdAt: review.at,
      attempts: 1,
      note: 'no',
      revision: null,
      finishedAt: review.at,
    };
    expect(blockState(block({ schedules: [failed] })).label).toBe('scheduled publish failed');
  });

  it('makes a fresh v4 request id for every publish', () => {
    const a = newRequestId();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(newRequestId()).not.toBe(a);
  });
});

describe('page builder', () => {
  const home = DEFAULT_CONTENT.home.sections;

  it('names sections by type and heading', () => {
    const grid = newSection('productGrid', 'productGrid');
    expect(sectionName(grid)).toBe('product grid or carousel: picked for you');
    expect(sectionName(newSection('trustBadges', 'trustBadges'))).toBe('trust badges');
    expect(sectionsOf('nope')).toEqual([]);
  });

  it('respects how many of each section a page may hold', () => {
    expect(roomFor(home, 'hero')).toBe(0);
    expect(roomFor(home, 'productGrid')).toBe(6);
    const full = Array.from({ length: MAX_SECTIONS }, (_, i) =>
      newSection('faq', `faq-${String(i)}`),
    );
    expect(roomFor(full, 'splitBanner')).toBe(0);
  });

  it('duplicates a section right after itself with a fresh id', () => {
    const page = [...home, newSection('splitBanner', 'splitBanner')];
    const i = page.length - 1;
    const next = duplicateSection(page, i);
    expect(next).toHaveLength(page.length + 1);
    expect(next[i + 1]?.id).toBe('splitBanner-2');
    expect(next[i + 1]?.props).toEqual(page[i]?.props);
    expect(next[i + 1]?.props).not.toBe(page[i]?.props);
    expect(CONTENT_SCHEMAS.home.safeParse({ sections: next }).success).toBe(true);
  });

  it('finds the first section with an error', () => {
    expect(firstErrorSection(['sections.4.props.heading.script', 'sections.2', 'seo'])).toBe(2);
    expect(firstErrorSection(['sections'])).toBeNull();
  });

  it('starts each product source with valid settings', () => {
    const o = { categories: [], collections: [] };
    expect(newSource('bestsellers', o)).toEqual({ kind: 'bestsellers' });
    expect(newSource('filter', o)).toMatchObject({ kind: 'filter', sort: 'newest' });
  });
});

describe('undo and redo', () => {
  it('joins quick edits into one step and walks back and forward', () => {
    let h = startHistory('a');
    h = record(h, 'ab', 1000, 'title');
    h = record(h, 'abc', 1000 + COALESCE_MS - 1, 'title');
    expect(h.past).toEqual(['a']);
    h = record(h, 'abcd', 5000, 'title');
    expect(h.past).toEqual(['a', 'abc']);
    // A quick change to another field is a step of its own.
    h = record(h, 'abcde', 5001, 'sections');
    expect(h.past).toEqual(['a', 'abc', 'abcd']);
    h = undo(h);
    expect(h.present).toBe('abcd');
    h = undo(undo(h));
    expect(h.present).toBe('a');
    expect(undo(h)).toBe(h);
    h = redo(h);
    expect(h.present).toBe('abc');
    // A new edit drops what could be redone.
    h = recordStep(h, 'x');
    expect(h.future).toEqual([]);
    expect(h.past).toEqual(['a', 'abc']);
  });
});

describe('unsaved edits kept in the browser', () => {
  afterEach(() => {
    clearBackup('seo');
    vi.unstubAllGlobals();
  });

  it('keeps a copy for its draft revision only', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    });
    writeBackup('seo', { draftRev: 3, at: 1, draft: { title: 'x' } });
    expect(store.has(backupKey('seo'))).toBe(true);
    expect(readBackup('seo', 3)?.draft).toEqual({ title: 'x' });
    // Someone saved a newer draft: the copy is dropped.
    expect(readBackup('seo', 4)).toBeNull();
    expect(store.has(backupKey('seo'))).toBe(false);
    store.set(backupKey('seo'), '{broken');
    expect(readBackup('seo', 3)).toBeNull();
  });
});

describe('scheduling in India time', () => {
  it('reads the picker as India time and shows instants in India time', () => {
    expect(fromIndiaInput('2026-12-24T18:30')).toBe('2026-12-24T18:30:00+05:30');
    expect(Date.parse(fromIndiaInput('2026-12-24T18:30') ?? '')).toBe(
      Date.parse('2026-12-24T13:00:00Z'),
    );
    expect(fromIndiaInput('2026-12-24')).toBeNull();
    expect(fromIndiaInput('')).toBeNull();
    expect(toIndiaInput(new Date('2026-12-24T13:00:00Z'))).toBe('2026-12-24T18:30');
    // Just before midnight UTC is already the next morning in India.
    expect(toIndiaInput(new Date('2026-12-31T23:00:00Z'))).toBe('2027-01-01T04:30');
    expect(indiaTime('2026-12-24T13:00:00Z')).toMatch(/24 Dec 2026.*6:30.*pm IST/i);
  });
});
