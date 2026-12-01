import { DEFAULT_CHECKOUT_SETTINGS, DEFAULT_CONTENT } from '@bb/shared';
import type { Metadata } from 'next';
import Image from '@/components/ui/Image';
import Link from 'next/link';
import { HeartsBand } from '@/components/brand/HeartsBand';
import { Ornament } from '@/components/brand/Ornament';
import { Wordmark } from '@/components/brand/Wordmark';
import { AnnouncementBar } from '@/components/layout/AnnouncementBar';
import { Footer } from '@/components/layout/Footer';
import { MobileTabBar } from '@/components/layout/MobileTabBar';
import { NicheTile } from '@/components/product/NicheTile';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { announcementMessages, announcementShort, publishedPolicies } from '@/lib/site-content';
import { demoProducts } from './demo-data';
import { StyleguideChrome } from './StyleguideChrome';
import {
  AccordionDemo,
  DemoProductCard,
  FormsDemo,
  OverlaysDemo,
  ProductGridDemo,
  SkeletonDemo,
} from './StyleguideDemos';

export const metadata: Metadata = {
  title: 'design system',
  robots: { index: false, follow: false },
};

const palette = [
  { name: 'paper', hex: '#FFF6F4', use: 'page background' },
  { name: 'blush', hex: '#FFE9E8', use: 'brand bands (logo bg)' },
  { name: 'petal', hex: '#FAD9D6', use: 'chips, image sets' },
  { name: 'line', hex: '#F0CFCB', use: 'borders, dividers' },
  { name: 'doodle', hex: '#F0C0BA', use: 'heart pattern' },
  { name: 'heart', hex: '#D9667A', use: 'wishlist only' },
  { name: 'rose gold', hex: '#C08868', use: 'ampersand, script, ornaments' },
  { name: 'deep rose', hex: '#B67477', use: 'tags, footer, bands · large text' },
  { name: 'rose', hex: '#8F4F55', use: 'links, sale · 5.8:1' },
  { name: 'cocoa', hex: '#9C684E', use: 'wordmark, headlines ≥24px · 4.4:1' },
  { name: 'cocoa 700', hex: '#7A4B37', use: 'secondary text · 6.8:1' },
  { name: 'ink', hex: '#4A2E24', use: 'body, buttons · 11.6:1' },
  { name: 'sage', hex: '#52715A', use: 'success, savings, “free” · 5.1:1' },
  { name: 'rose gold · text', hex: '#BA8262', use: 'script words · 3.1:1 (AA large)' },
  { name: 'deep rose · band', hex: '#A0606A', use: 'footer, announcement · 4.5:1 with paper' },
] as const;

const typeRows = [
  {
    spec: ['display · Jost 300', '92 / 0.98 · +5% · lowercase'],
    sample: (
      <div className="text-[48px] leading-none font-light tracking-[0.05em] text-cocoa lg:text-[72px]">
        everything
      </div>
    ),
  },
  {
    spec: ['accent · Pinyon Script', 'one word per headline, rose gold'],
    sample: <div className="script text-[56px] leading-none lg:text-[80px]">she loves</div>,
  },
  {
    spec: ['section · Jost 300 · 48'],
    sample: <div className="h2 m-0">pick your era</div>,
  },
  {
    spec: ['eyebrow · Jost 500 · 12 · +24%'],
    sample: <div className="eyebrow">just landed · friday drop</div>,
  },
  {
    spec: ['body · Jost 400 · 15–18 / 1.6'],
    sample: (
      <div className="text-[17px] leading-[1.6]">
        Jewellery, handbags, watches, tumblers and cute gifts, packed by hand.
      </div>
    ),
  },
  {
    spec: ['price · Jost 600 · tabular'],
    sample: (
      <div>
        <span className="price text-[20px]">₹649</span> <span className="mrp">₹899</span>{' '}
        <span className="off">28% off</span>
      </div>
    ),
  },
  {
    spec: ['note · Caveat · gift notes only'],
    sample: <div className="hand text-[32px] text-cocoa-700">happy 21st, bestie ♡</div>,
  },
];

function SectionTitle({ children, note }: { children: string; note?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="h2 m-0">{children}</h2>
      {note ? <span className="muted text-[13px]">{note}</span> : null}
    </div>
  );
}

const pearl = demoProducts[0];

export default function StyleguidePage() {
  const settings = DEFAULT_CHECKOUT_SETTINGS;
  return (
    <StyleguideChrome
      top={
        <AnnouncementBar
          messages={announcementMessages(
            DEFAULT_CONTENT.announcements,
            settings,
            DEFAULT_CONTENT.store,
          )}
          short={announcementShort(DEFAULT_CONTENT.announcements, settings, DEFAULT_CONTENT.store)}
        />
      }
    >
      <main id="main" className="pb-24">
        {/* ---------- DesignSystem.html, section by section ---------- */}
        <div className="mx-auto flex max-w-[1440px] flex-col gap-16 px-5 py-12 lg:px-20 lg:py-[72px]">
          <section className="grid items-center gap-12 lg:grid-cols-[1fr_380px]">
            <div>
              <div className="eyebrow">design system · v2 · built from your logo files</div>
              <h1 className="m-0 mt-[22px]">
                <Wordmark height={105} maxWidth={620} alt="blush & bae design system" />
              </h1>
              <Image
                src="/brand/tagline.png"
                alt="everything she loves, all in one place"
                width={1200}
                height={107}
                className="mt-[18px] block h-auto w-full max-w-[560px]"
              />
              <p className="muted mt-7 mb-0 max-w-[640px] text-[17px] leading-[1.65]">
                Lowercase, widely spaced geometric letters with heart counters; a rose-gold script
                ampersand; blush pink paper; hand-drawn hearts; and the arched niches from the
                store. Soft and sweet, never loud.
              </p>
            </div>
            <div className="flex items-end gap-4 lg:gap-6">
              <div className="flex h-[180px] w-[150px] items-center justify-center rounded-[999px_999px_16px_16px] bg-blush lg:h-[230px] lg:w-[190px]">
                <Image
                  src="/brand/monogram.png"
                  alt="bb monogram"
                  width={127}
                  height={150}
                  className="h-[115px] w-auto lg:h-[150px]"
                />
              </div>
              <div className="flex h-[240px] w-[140px] flex-col items-center justify-end rounded-[14px] bg-deeprose-band pb-[22px] lg:h-[300px] lg:w-[160px]">
                <Wordmark height={22} maxWidth={130} tone="ivory" alt="wordmark in ivory" />
                <div className="mt-1.5 text-[10px] tracking-[0.14em] text-paper">
                  everything she loves
                </div>
              </div>
            </div>
          </section>

          <section aria-labelledby="sg-colour">
            <div id="sg-colour">
              <SectionTitle note="sampled from the logo, banner and tags · contrast on paper #FFF6F4">
                colour
              </SectionTitle>
            </div>
            <ul className="m-0 mt-[22px] grid list-none grid-cols-2 gap-4 p-0 sm:grid-cols-3 lg:grid-cols-6">
              {palette.map((c) => (
                <li
                  key={c.name}
                  className="overflow-hidden rounded-[16px] border border-line bg-paper"
                >
                  <div className="h-24" style={{ background: c.hex }} />
                  <div className="px-3.5 py-3">
                    <div className="text-[15px] font-medium">{c.name}</div>
                    <div className="muted mt-0.5 text-[12px]">
                      {c.hex} · {c.use}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <div className="grid gap-14 lg:grid-cols-[1.3fr_1fr]">
            <section>
              <SectionTitle>type</SectionTitle>
              <div className="mt-5 border-t border-line">
                {typeRows.map((row, i) => (
                  <div
                    key={row.spec[0]}
                    className={`grid items-center gap-5 py-4 sm:grid-cols-[190px_1fr] ${i < typeRows.length - 1 ? 'border-b border-line' : ''}`}
                  >
                    <div className="text-[12px] text-rose">
                      {row.spec.map((s) => (
                        <span key={s} className="block">
                          {s}
                        </span>
                      ))}
                    </div>
                    {row.sample}
                  </div>
                ))}
              </div>
            </section>

            <section className="flex flex-col gap-[22px]">
              <SectionTitle>components</SectionTitle>
              <div className="flex flex-wrap gap-3">
                <Button asChild variant="dark">
                  <Link href="/shop?sort=newest">shop new in</Link>
                </Button>
                <Button asChild variant="line">
                  <Link href="/shop/hampers">shop hampers</Link>
                </Button>
                <Button asChild variant="rose">
                  <Link href="/collections/under-499">under ₹499</Link>
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-2" aria-label="chip and badge styles">
                <span className="chip on">all</span>
                <span className="chip">hoops</span>
                <span className="chip">under ₹499</span>
                <Badge outlined>new</Badge>
                <Badge outlined>customise</Badge>
              </div>
              <div className="grid grid-cols-3 gap-4">
                {pearl ? (
                  <DemoProductCard
                    product={{
                      ...pearl,
                      name: 'Pearl Drop Huggies',
                      rating: null,
                      swatches: [],
                      stockLeft: null,
                    }}
                    compact
                  />
                ) : null}
                <NicheTile href="/shop/tumblers" label="tumblers" count={36} tone="t2" />
                <NicheTile href="/shop/hampers" label="hampers" count={24} tone="t3" />
              </div>
              <Ornament>♡ ornament divider, from the tagline ♡</Ornament>
            </section>
          </div>

          <div className="grid gap-6 md:grid-cols-3">
            <div className="rounded-[20px] bg-blush p-7">
              <h3 className="m-0 text-[20px] font-normal tracking-[0.04em]">shape</h3>
              <p className="muted mt-4 mb-0 text-[14px] leading-[1.6]">
                Pill buttons and chips. Product images get an arched top (18 px), category and
                campaign tiles use full store arches. Cards 16–24 px. No sharp corners except
                dividers.
              </p>
            </div>
            <HeartsBand as="div" className="rounded-[20px] p-7">
              <h3 className="m-0 text-[20px] font-normal tracking-[0.04em]">pattern</h3>
              <p className="muted mt-4 mb-0 text-[14px] leading-[1.6]">
                Hand-drawn hearts from your banners, at low contrast, only on blush bands: hero,
                gifting, newsletter. Never behind product photos or text blocks.
              </p>
            </HeartsBand>
            <div className="rounded-[20px] bg-blush p-7">
              <h3 className="m-0 text-[20px] font-normal tracking-[0.04em]">motion</h3>
              <p className="muted mt-4 mb-0 text-[14px] leading-[1.6]">
                ease-out (.22,1,.36,1) for entrances · spring overshoot for hearts and gift items ·
                120 / 200 / 320 / 560 / 900 ms · transform and opacity only · reduced-motion turns
                everything into short fades.
              </p>
            </div>
          </div>
        </div>

        {/* ---------- every component, working ---------- */}
        <div className="page-x flex flex-col gap-16 border-t border-line pt-16">
          <section aria-labelledby="sg-buttons" className="flex flex-col gap-5">
            <h2 id="sg-buttons" className="h2 m-0">
              buttons
            </h2>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="dark">dark · 52</Button>
              <Button variant="line">line · 52</Button>
              <Button variant="rose">rose · 52</Button>
              <Button variant="dark" size="sm">
                dark · 44
              </Button>
              <Button variant="line" size="sm">
                line · 44
              </Button>
              <Button variant="dark" disabled>
                disabled
              </Button>
            </div>
            <div className="flex flex-wrap gap-3 rounded-[24px] bg-deeprose-band p-6">
              <Button variant="light">light on a band</Button>
              <Button variant="outline-light">outline on a band</Button>
            </div>
          </section>

          <section aria-labelledby="sg-forms" className="flex flex-col gap-5">
            <h2 id="sg-forms" className="h2 m-0">
              form fields
            </h2>
            <FormsDemo />
          </section>

          <section aria-labelledby="sg-overlays" className="flex flex-col gap-5">
            <h2 id="sg-overlays" className="h2 m-0">
              drawers, sheets, dialogs &amp; toast
            </h2>
            <OverlaysDemo />
          </section>

          <section aria-labelledby="sg-cards">
            <h2 id="sg-cards" className="sr-only">
              product cards and tabs
            </h2>
            <ProductGridDemo />
          </section>

          <section aria-labelledby="sg-accordion" className="grid gap-8 lg:grid-cols-2">
            <div>
              <h2 id="sg-accordion" className="h2 m-0 mb-5">
                accordion
              </h2>
              <AccordionDemo />
            </div>
            <div>
              <h2 className="h2 m-0 mb-5">category niches</h2>
              <div className="grid grid-cols-3 gap-3 lg:gap-5">
                {(['jewellery', 'handbags', 'watches'] as const).map((c, i) => (
                  <NicheTile
                    key={c}
                    href={`/shop/${c}`}
                    label={c}
                    count={[186, 68, 41][i] ?? null}
                    tone={(['blush', 't4', 't3'] as const)[i] ?? 'blush'}
                  />
                ))}
              </div>
            </div>
          </section>

          <section aria-labelledby="sg-loading" className="flex flex-col gap-5">
            <h2 id="sg-loading" className="h2 m-0">
              loading
            </h2>
            <SkeletonDemo />
          </section>
        </div>
      </main>
      <Footer
        navigation={DEFAULT_CONTENT.navigation}
        store={DEFAULT_CONTENT.store}
        published={publishedPolicies(DEFAULT_CONTENT.pages)}
      />
      <MobileTabBar />
    </StyleguideChrome>
  );
}
