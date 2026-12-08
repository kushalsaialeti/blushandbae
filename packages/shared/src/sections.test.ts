import { describe, expect, it } from 'vitest';
import { CONTENT_SCHEMAS, DEFAULT_CONTENT, readContentBlock } from './content';
import {
  collectionLandingSchema,
  EMPTY_LANDING,
  readLanding,
  DEFAULT_HOME,
  freeSectionId,
  homeContentSchema,
  LAUNCH_SECTIONS,
  newSection,
  readHome,
  SECTION_DEFAULTS,
  SECTION_PROPS,
  SECTION_TYPES,
  upgradeHome,
} from './sections';

/** The home page as it was stored before Phase 5. */
function oldHome() {
  const byType = Object.fromEntries(DEFAULT_HOME.sections.map((s) => [s.type, s.props]));
  return {
    ...byType,
    hero: { ...byType.hero, script: 'adores' },
    sections: LAUNCH_SECTIONS.filter((t) => t !== 'hero')
      .reverse()
      .map((id) => ({ id, visible: id !== 'instagram' })),
  };
}

describe('section registry', () => {
  it('every type starts valid', () => {
    for (const t of SECTION_TYPES) {
      expect(SECTION_PROPS[t].safeParse(SECTION_DEFAULTS[t]).success, t).toBe(true);
    }
    expect(homeContentSchema.safeParse(DEFAULT_HOME).success).toBe(true);
    expect(CONTENT_SCHEMAS.home.safeParse(DEFAULT_CONTENT.home).success).toBe(true);
  });

  it('upgrades the old home shape without losing anything', () => {
    const page = readHome(oldHome());
    expect(page?.sections.map((s) => s.id)).toEqual([
      'hero',
      ...LAUNCH_SECTIONS.filter((t) => t !== 'hero').reverse(),
    ]);
    const hero = page?.sections[0];
    expect(hero?.type === 'hero' && hero.props.script).toBe('adores');
    expect(page?.sections.find((s) => s.id === 'instagram')?.visible).toBe(false);
    // A page already in the new shape is left as it is.
    expect(upgradeHome(DEFAULT_HOME)).toBe(DEFAULT_HOME);
  });

  it('drops a broken section but keeps the page', () => {
    const page = {
      sections: [
        ...DEFAULT_HOME.sections,
        { id: 'mystery', type: 'marquee', visible: true, layout: {}, props: {} },
        { ...newSection('faq', 'faq'), props: { items: 'nope' } },
      ],
    };
    expect(readContentBlock('home', page).sections).toHaveLength(DEFAULT_HOME.sections.length);
    expect(readContentBlock('home', 42)).toEqual(DEFAULT_CONTENT.home);
  });

  it('limits how often a type appears, and ids are unique', () => {
    const twoHeroes = { sections: [...DEFAULT_HOME.sections, newSection('hero', 'hero-2')] };
    expect(homeContentSchema.safeParse(twoHeroes).success).toBe(false);
    const sameId = { sections: [newSection('faq', 'x'), newSection('promoImage', 'x')] };
    expect(homeContentSchema.safeParse(sameId).success).toBe(false);
    expect(freeSectionId('faq', [{ id: 'faq' }, { id: 'faq-2' }])).toBe('faq-3');
  });

  it('needs image descriptions and safe links', () => {
    const banner = {
      ...SECTION_DEFAULTS.splitBanner,
      image: 'https://res.cloudinary.com/demo/image/upload/v1/x.jpg',
    };
    expect(SECTION_PROPS.splitBanner.safeParse(banner).success).toBe(false);
    expect(SECTION_PROPS.splitBanner.safeParse({ ...banner, imageAlt: 'a pink bow' }).success).toBe(
      true,
    );
    expect(
      SECTION_PROPS.promoImage.safeParse({ ...SECTION_DEFAULTS.promoImage, link: 'javascript:x' })
        .success,
    ).toBe(false);
    expect(
      SECTION_PROPS.videoHero.safeParse({
        ...SECTION_DEFAULTS.videoHero,
        video: 'https://example.com/v.mp4',
      }).success,
    ).toBe(false);
  });
});

describe('collection landing pages', () => {
  it('takes only the landing section types, and reads broken data as empty', () => {
    const ok = { sections: [newSection('splitBanner', 'splitBanner'), newSection('faq', 'faq')] };
    expect(collectionLandingSchema.safeParse(ok).success).toBe(true);
    const hero = { sections: [newSection('hero', 'hero')] };
    expect(collectionLandingSchema.safeParse(hero).success).toBe(false);
    expect(readLanding(hero)).toEqual({ sections: [] });
    expect(readLanding({ sections: [...hero.sections, ...ok.sections] }).sections).toHaveLength(2);
    expect(readLanding(null)).toEqual(EMPTY_LANDING);
  });
});
