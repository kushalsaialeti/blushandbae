import { describe, expect, it } from 'vitest';
import { DEFAULT_CONTENT } from './content';
import {
  contentDiff,
  contentRequestChangesSchema,
  contentScheduleSchema,
  endedCountdowns,
  showValue,
} from './publishing';
import { newSection } from './sections';

describe('contentDiff', () => {
  it('finds nothing between equal versions', () => {
    expect(contentDiff(DEFAULT_CONTENT.seo, structuredClone(DEFAULT_CONTENT.seo))).toEqual([]);
  });

  it('lists each changed field with a readable label, before and after', () => {
    const before = { title: 'old', socialImage: null, nested: { someField: true } };
    const after = { title: 'new', socialImage: 'https://x/y.jpg', nested: { someField: false } };
    expect(contentDiff(before, after)).toEqual([
      { path: 'title', label: 'title', kind: 'changed', before: 'old', after: 'new' },
      {
        path: 'socialImage',
        label: 'social image',
        kind: 'changed',
        before: '—',
        after: 'https://x/y.jpg',
      },
      {
        path: 'nested.someField',
        label: 'nested › some field',
        kind: 'changed',
        before: 'yes',
        after: 'no',
      },
    ]);
  });

  it('matches sections by id, so a move is an order change and an edit names the section', () => {
    const hero = newSection('hero', 'hero');
    const faq = newSection('faq', 'faq');
    const before = { sections: [hero, faq] };
    const edited = { ...hero, props: { ...hero.props, eyebrow: 'brand new' } };
    const after = { sections: [faq, edited] };
    const changes = contentDiff(before, after);
    expect(changes.map((c) => c.label)).toEqual(['sections › hero › eyebrow', 'sections › order']);
    expect(changes[0]?.after).toBe('brand new');
    expect(changes[1]).toMatchObject({ before: 'hero, FAQ', after: 'FAQ, hero' });
  });

  it('reports added and removed sections and list items', () => {
    const faq = newSection('faq', 'faq');
    expect(contentDiff({ sections: [] }, { sections: [faq] })).toEqual([
      expect.objectContaining({ kind: 'added', label: 'sections › FAQ', before: null }),
    ]);
    expect(contentDiff({ items: ['a', 'b'] }, { items: ['a'] })).toEqual([
      expect.objectContaining({ kind: 'removed', path: 'items.1', before: 'b', after: null }),
    ]);
  });

  it('keeps long values short', () => {
    expect(showValue('x'.repeat(500)).length).toBe(160);
    expect(showValue('')).toBe('—');
  });
});

describe('endedCountdowns', () => {
  const now = new Date('2026-12-08T12:00:00Z');
  const countdown = (endsAt: string | null, visible = true) => {
    const s = newSection('countdown', `countdown-${String(endsAt)}-${String(visible)}`);
    return { ...s, visible, props: { ...s.props, endsAt } };
  };

  it('names visible countdowns whose end time has passed', () => {
    const home = {
      sections: [
        newSection('hero', 'hero'),
        countdown('2026-12-01T00:00:00Z'),
        countdown('2027-01-01T00:00:00Z'),
        countdown(null),
        countdown('2026-12-01T00:00:00Z', false),
      ],
    };
    expect(endedCountdowns(home, now)).toEqual(['countdown (#2)']);
    expect(endedCountdowns(DEFAULT_CONTENT.seo, now)).toEqual([]);
  });
});

describe('workflow schemas', () => {
  it('needs a note to send a draft back, and a time with an offset to schedule', () => {
    expect(contentRequestChangesSchema.safeParse({ draftRev: 2, note: '  ' }).success).toBe(false);
    expect(contentRequestChangesSchema.safeParse({ draftRev: 2, note: 'shorter' }).success).toBe(
      true,
    );
    const base = { draftRev: 1, idempotencyKey: '7f1d1c8e-8e1f-4b0a-9a8f-2a6b5c1d2e3f' };
    expect(
      contentScheduleSchema.safeParse({ ...base, runAt: '2026-12-24T18:30:00+05:30' }).success,
    ).toBe(true);
    expect(contentScheduleSchema.safeParse({ ...base, runAt: '2026-12-24T18:30' }).success).toBe(
      false,
    );
  });
});
