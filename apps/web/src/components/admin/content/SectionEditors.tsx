'use client';

/**
 * The form for each page section type. Every field path is relative to the section's props
 * (the page builder wraps each form in a ScopedDraft). A missing type fails the type check.
 */
import {
  CATALOG_SORTS,
  CONTENT_TONES,
  PRODUCT_SOURCE_KINDS,
  SECTION_BACKGROUND_LABELS,
  SECTION_BACKGROUNDS,
  TRUST_ICONS,
  type CatalogSort,
  type SectionProps,
  type SectionType,
  type TrustIcon,
} from '@bb/shared';
import type { ReactNode } from 'react';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { ProductSlugsField, useCatalogOptions, type CatalogOptions } from './catalog-options';
import {
  DateTimeField,
  fieldId,
  HeadingField,
  ImageField,
  LinkField,
  ListField,
  NumberField,
  OptionalLinkField,
  Row,
  SelectField,
  StringListField,
  SwitchField,
  TextField,
  useDraft,
  VideoField,
} from './fields';

const TONE_LABELS: Record<(typeof CONTENT_TONES)[number], string> = {
  blush: 'blush',
  t2: 'petal',
  t3: 'rose tint',
  t4: 'warm tint',
  dark: 'deep rose (light text)',
};

const SORT_LABELS: Record<CatalogSort, string> = {
  featured: 'featured first',
  newest: 'newest first',
  price_asc: 'price, low to high',
  price_desc: 'price, high to low',
  top_rated: 'best rated',
};

const TRUST_ICON_LABELS: Record<TrustIcon, string> = {
  truck: 'delivery truck',
  gift: 'gift',
  shield: 'shield (secure)',
  heart: 'heart',
  sparkles: 'sparkles',
  package: 'parcel',
  returns: 'returns arrow',
  phone: 'phone',
  star: 'star',
  leaf: 'leaf',
};

const backgroundOptions = SECTION_BACKGROUNDS.map((b) => ({
  value: b,
  label: SECTION_BACKGROUND_LABELS[b],
}));

function Eyebrow() {
  return <TextField path="eyebrow" label="small line above (optional)" />;
}

function CategorySlugs({ path, max, hint }: { path: string; max: number; hint: string }) {
  const { categories } = useCatalogOptions();
  return (
    <ListField
      path={path}
      label="categories to show"
      hint={hint}
      max={max}
      itemLabel={(i) => `category ${String(i + 1)}`}
      newItem={() => categories[0]?.slug ?? ''}
      render={(p) => (
        <SelectField
          path={p}
          label="category"
          options={categories.map((c) => ({
            value: c.slug,
            label: c.parentId ? `— ${c.name}` : c.name,
          }))}
        />
      )}
    />
  );
}

const collectionOptions = (o: CatalogOptions) =>
  o.collections.map((c) => ({ value: c.slug, label: c.title }));

// ---------- the launch sections ----------

function HeroEditor() {
  const d = useDraft();
  return (
    <>
      <p className="muted m-0 text-[14px]">
        The big first screen. Its headline is the page’s main heading, so the hero shows on phones
        and computers alike.
      </p>
      <TextField path="eyebrow" label="small line above the headline" />
      <Row>
        <TextField path="lineOne" label="headline, first line" />
        <TextField path="lineTwo" label="headline, word before the script word" />
      </Row>
      <Row>
        <TextField path="script" label="script word" hint="shown large in the script font" />
        <TextField path="tagline" label="smaller line under the headline" />
      </Row>
      <TextField path="body" label="paragraph (desktop)" multiline />
      <LinkField path="primary" label="main button" />
      <SwitchField path="secondary.enabled" label="show a second button" />
      {d.get('secondary.enabled') === true ? (
        <>
          <LinkField path="secondary" label="second button" />
          <TextField path="secondary.shortLabel" label="second button, short text for phones" />
        </>
      ) : null}
      <StringListField
        path="trust"
        label="trust line items"
        itemName="item"
        max={4}
        hint="Short promises under the buttons, e.g. “ships in 24 hrs”. Only add what’s true."
      />
      <SelectField
        path="chips.mode"
        label="product chips on the picture"
        options={[
          { value: 'newest', label: 'the two newest products' },
          { value: 'pick', label: 'two products I pick' },
          { value: 'off', label: 'none' },
        ]}
      />
      {d.get('chips.mode') === 'pick' ? (
        <ProductSlugsField path="chips.slugs" label="products for the chips" max={2} />
      ) : null}
      <SwitchField path="note.enabled" label="show the handwritten note" />
      {d.get('note.enabled') === true ? (
        <TextField
          path="note.text"
          label="handwritten note"
          hint="{dropSchedule} fills in the drop schedule from store info."
        />
      ) : null}
      <ImageField path="image" label="hero picture" required />
      <TextField
        path="imageAlt"
        label="picture description"
        hint="For screen readers: say what the picture shows."
      />
    </>
  );
}

function CategoriesEditor() {
  return (
    <>
      <Eyebrow />
      <HeadingField path="heading" label="heading" />
      <CategorySlugs
        path="slugs"
        max={7}
        hint="Leave empty to show the first seven in their admin order."
      />
    </>
  );
}

function NewArrivalsEditor() {
  const o = useCatalogOptions();
  return (
    <>
      <Eyebrow />
      <HeadingField path="heading" label="heading" />
      <SelectField
        path="collectionSlug"
        label="products shown"
        nullLabel="the newest products"
        options={collectionOptions(o)}
      />
      <LinkField path="viewAll" label="“view all” link" />
    </>
  );
}

function AestheticsEditor() {
  const o = useCatalogOptions();
  const options = collectionOptions(o);
  return (
    <>
      <Eyebrow />
      <HeadingField path="heading" label="heading" />
      <TextField path="intro" label="short paragraph (desktop)" multiline rows={2} />
      <ListField
        path="tiles"
        label="tiles"
        hint="Up to four collections. The first is the tall arch."
        min={1}
        max={4}
        itemLabel={(i) => `tile ${String(i + 1)}`}
        newItem={() => ({
          collectionSlug: o.collections[0]?.slug ?? '',
          plain: 'new tile',
          script: '',
          tone: 'blush',
          image: null,
        })}
        render={(p) => (
          <>
            <SelectField path={`${p}.collectionSlug`} label="collection" options={options} />
            <Row>
              <TextField path={`${p}.plain`} label="title" />
              <TextField path={`${p}.script`} label="script word (optional)" />
            </Row>
            <SelectField
              path={`${p}.tone`}
              label="colour (when there’s no photo)"
              options={CONTENT_TONES.map((t) => ({ value: t, label: TONE_LABELS[t] }))}
            />
            <ImageField path={`${p}.image`} label="photo (optional)" />
          </>
        )}
      />
    </>
  );
}

function TrendingEditor() {
  return (
    <>
      <p className="muted m-0 text-[14px]">The products come from the shop itself.</p>
      <HeadingField path="heading" label="heading" />
      <Row>
        <TextField path="tabs.trending" label="first tab" />
        <TextField path="tabs.bestsellers" label="second tab" />
      </Row>
      <TextField path="tabs.gifts" label="third tab" />
      <LinkField path="viewAll" label="“view all” link (phones)" />
    </>
  );
}

function HampersEditor() {
  return (
    <>
      <p className="muted m-0 text-[14px]">Shows the three newest hampers.</p>
      <Eyebrow />
      <HeadingField path="heading" label="heading" />
      <TextField path="body" label="paragraph (desktop)" multiline rows={2} />
      <LinkField path="primary" label="main button" />
      <OptionalLinkField
        path="secondary"
        label="second button"
        fallback={{ label: 'build your own', href: '/gifting/build' }}
      />
    </>
  );
}

function LookEditor() {
  const o = useCatalogOptions();
  return (
    <>
      <p className="muted m-0 text-[14px]">
        The look photo is the collection’s hero image; its first three products get the numbered
        spots.
      </p>
      <Eyebrow />
      <SelectField path="collectionSlug" label="collection" options={collectionOptions(o)} />
      {[0, 1, 2].map((i) => (
        <Row key={i}>
          <NumberField
            path={`spots.${String(i)}.x`}
            label={`spot ${String(i + 1)}: across (%)`}
            min={5}
            max={95}
          />
          <NumberField
            path={`spots.${String(i)}.y`}
            label={`spot ${String(i + 1)}: down (%)`}
            min={5}
            max={95}
          />
        </Row>
      ))}
    </>
  );
}

function StudioEditor() {
  return (
    <>
      <Eyebrow />
      <HeadingField path="heading" label="heading" />
      {[0, 1, 2].map((i) => (
        <fieldset key={i} className="m-0 flex flex-col gap-3 border-0 p-0">
          <legend className="field-label p-0">step {i + 1}</legend>
          <Row>
            <TextField path={`steps.${String(i)}.title`} label="title" />
            <TextField path={`steps.${String(i)}.short`} label="short title (phones)" />
          </Row>
          <TextField path={`steps.${String(i)}.sub`} label="detail" />
        </fieldset>
      ))}
      <TextField path="note" label="handwritten gift note on the box" />
      <LinkField path="primary" label="main button" />
      <OptionalLinkField
        path="secondary"
        label="second button"
        fallback={{ label: 'gift finder quiz', href: '/gifting/finder' }}
      />
    </>
  );
}

function CustomisationEditor() {
  return (
    <>
      <p className="muted m-0 text-[14px]">
        The store card shows only once the store address is filled in (store info).
      </p>
      <Eyebrow />
      <HeadingField path="heading" label="heading" />
      <TextField path="body" label="paragraph (desktop)" multiline rows={2} />
      <LinkField path="cta" label="button" />
      <ImageField path="image" label="photo (optional)" />
      <TextField
        path="sampleName"
        label="sample name on the placeholder"
        hint="Shown only while there’s no photo."
      />
      <TextField path="storeEyebrow" label="store card: small line" />
      <HeadingField path="storeHeading" label="store card heading" />
      <ImageField path="storeImage" label="store photo (optional)" />
    </>
  );
}

function InstagramEditor() {
  return (
    <>
      <p className="muted m-0 text-[14px]">The handle and link come from store info.</p>
      <Eyebrow />
      <HeadingField path="heading" label="heading" />
      <ListField
        path="images"
        label="photos"
        max={6}
        itemLabel={(i) => `photo ${String(i + 1)}`}
        newItem={() => ''}
        render={(p, i) => <ImageField path={p} label={`photo ${String(i + 1)}`} required />}
      />
    </>
  );
}

function NewsletterEditor() {
  return (
    <>
      <p className="muted m-0 text-[14px]">
        With a live first-order coupon, the heading names its discount instead.
      </p>
      <Eyebrow />
      <HeadingField path="heading" label="heading" />
      <TextField path="body" label="paragraph (desktop)" multiline rows={2} />
      <TextField path="success" label="message after signing up" />
    </>
  );
}

// ---------- the new sections ----------

function PhoneHeading() {
  const d = useDraft();
  const on = d.get('mobileHeading') !== null && d.get('mobileHeading') !== undefined;
  return (
    <div className="flex flex-col gap-3">
      <Switch
        checked={on}
        label="a shorter heading on phones"
        onCheckedChange={(v) => {
          d.set('mobileHeading', v ? d.get('heading') : null);
        }}
      />
      {on ? <HeadingField path="mobileHeading" label="heading on phones" /> : null}
    </div>
  );
}

/** The main and phone pictures, plus the description screen readers hear. */
function Pictures({ hint }: { hint?: string }) {
  return (
    <>
      <ImageField path="image" label="picture" />
      <ImageField path="mobileImage" label="picture on phones (optional, a taller crop)" />
      <TextField
        path="imageAlt"
        label="picture description"
        hint={hint ?? 'For screen readers: say what the picture shows.'}
      />
    </>
  );
}

function SplitBannerEditor() {
  return (
    <>
      <Eyebrow />
      <HeadingField path="heading" label="heading" />
      <PhoneHeading />
      <TextField path="body" label="paragraph (optional)" multiline rows={3} />
      <OptionalLinkField
        path="cta"
        label="button"
        fallback={{ label: 'shop now', href: '/shop' }}
      />
      <Pictures />
      <Row>
        <SelectField
          path="imageSide"
          label="picture on the (computers)"
          options={[
            { value: 'left', label: 'left' },
            { value: 'right', label: 'right' },
          ]}
        />
        <SelectField path="background" label="background" options={backgroundOptions} />
      </Row>
    </>
  );
}

function PromoImageEditor() {
  const d = useDraft();
  const linked = typeof d.get('link') === 'string';
  return (
    <>
      <p className="muted m-0 text-[14px]">Nothing shows until a picture is added.</p>
      <Pictures />
      <SelectField
        path="shape"
        label="shape on computers"
        options={[
          { value: 'wide', label: 'wide banner' },
          { value: 'tall', label: 'tall, centred' },
        ]}
      />
      <Switch
        checked={linked}
        label="the picture is a link"
        onCheckedChange={(v) => {
          d.set('link', v ? '/shop' : null);
        }}
      />
      {linked ? (
        <TextField
          path="link"
          label="goes to"
          hint="a page like /shop/jewellery, or a full https:// link"
        />
      ) : null}
      <TextField path="caption" label="caption under the picture (optional)" />
    </>
  );
}

function ProductGridEditor() {
  const d = useDraft();
  const o = useCatalogOptions();
  const kind = d.get('source.kind');
  return (
    <>
      <Eyebrow />
      <HeadingField path="heading" label="heading" />
      <div id={fieldId(d.full('source'))} tabIndex={-1}>
        <Select<SourceKind>
          label="products shown"
          value={isSourceKind(kind) ? kind : 'newest'}
          options={PRODUCT_SOURCE_KINDS.map((k) => ({ value: k, label: SOURCE_LABELS[k] }))}
          onValueChange={(k) => {
            // A new source starts from its own settings.
            d.set('source', newSource(k, o));
          }}
        />
      </div>
      <SourceFields kind={isSourceKind(kind) ? kind : 'newest'} options={o} />
      <Row>
        <SelectField
          path="layout"
          label="layout"
          options={[
            { value: 'grid', label: 'grid' },
            { value: 'carousel', label: 'sideways carousel' },
          ]}
        />
        <NumberField path="limit" label="how many products" min={2} max={12} />
      </Row>
      <OptionalLinkField
        path="viewAll"
        label="“view all” link"
        fallback={{ label: 'view all', href: '/shop' }}
      />
    </>
  );
}

type SourceKind = (typeof PRODUCT_SOURCE_KINDS)[number];
const SOURCE_LABELS: Record<SourceKind, string> = {
  newest: 'the newest products',
  bestsellers: 'bestsellers',
  collection: 'a collection',
  filter: 'a category or tag',
};
const isSourceKind = (v: unknown): v is SourceKind =>
  typeof v === 'string' && (PRODUCT_SOURCE_KINDS as readonly string[]).includes(v);

/** The settings a product source starts with. */
export function newSource(
  kind: SourceKind,
  o: CatalogOptions,
): SectionProps<'productGrid'>['source'] {
  switch (kind) {
    case 'newest':
    case 'bestsellers':
      return { kind };
    case 'collection':
      return { kind, slug: o.collections[0]?.slug ?? '' };
    case 'filter':
      return { kind, category: null, tag: null, sort: 'newest', inStockOnly: true };
  }
}

/** Fields for the chosen product source. */
function SourceFields({ kind, options }: { kind: SourceKind; options: CatalogOptions }) {
  if (kind === 'collection') {
    return (
      <SelectField path="source.slug" label="collection" options={collectionOptions(options)} />
    );
  }
  if (kind === 'filter') {
    return (
      <>
        <SelectField
          path="source.category"
          label="category"
          nullLabel="any category"
          options={options.categories.map((c) => ({
            value: c.slug,
            label: c.parentId ? `— ${c.name}` : c.name,
          }))}
        />
        <TextField
          path="source.tag"
          label="tag (optional)"
          hint="Products with this tag, e.g. “gold”. Leave empty for any."
        />
        <SelectField
          path="source.sort"
          label="order"
          options={CATALOG_SORTS.map((s) => ({ value: s, label: SORT_LABELS[s] }))}
        />
        <SwitchField path="source.inStockOnly" label="only products in stock" />
      </>
    );
  }
  return null;
}

function CategoryCarouselEditor() {
  return (
    <>
      <Eyebrow />
      <HeadingField path="heading" label="heading" />
      <CategorySlugs
        path="slugs"
        max={12}
        hint="Leave empty to show every top-level category in admin order."
      />
      <SwitchField path="showIcons" label="show the category icons" />
    </>
  );
}

function FaqEditor() {
  return (
    <>
      <p className="muted m-0 text-[14px]">
        Nothing shows until you add a question. Only write answers that are true for the shop.
      </p>
      <Eyebrow />
      <HeadingField path="heading" label="heading" />
      <ListField
        path="items"
        label="questions"
        max={20}
        itemLabel={(i) => `question ${String(i + 1)}`}
        newItem={() => ({ question: '', answer: '' })}
        render={(p) => (
          <>
            <TextField path={`${p}.question`} label="question" />
            <TextField path={`${p}.answer`} label="answer" multiline rows={3} />
          </>
        )}
      />
    </>
  );
}

function TrustBadgesEditor() {
  return (
    <>
      <p className="muted m-0 text-[14px]">
        Nothing shows until you add a badge. Only add promises the shop keeps.
      </p>
      <ListField
        path="items"
        label="badges"
        max={6}
        itemLabel={(i) => `badge ${String(i + 1)}`}
        newItem={() => ({ icon: 'heart', title: '', text: '' })}
        render={(p) => (
          <>
            <SelectField
              path={`${p}.icon`}
              label="icon"
              options={TRUST_ICONS.map((t) => ({ value: t, label: TRUST_ICON_LABELS[t] }))}
            />
            <TextField path={`${p}.title`} label="promise" />
            <TextField path={`${p}.text`} label="detail (optional)" />
          </>
        )}
      />
    </>
  );
}

function CountdownEditor() {
  return (
    <>
      <p className="muted m-0 text-[14px]">
        Hidden until an end time is set, and hidden again once it has passed.
      </p>
      <Eyebrow />
      <HeadingField path="heading" label="heading" />
      <TextField path="body" label="paragraph (optional)" multiline rows={2} />
      <DateTimeField path="endsAt" label="ends at (India time)" />
      <OptionalLinkField
        path="cta"
        label="button"
        fallback={{ label: 'shop the sale', href: '/shop' }}
      />
      <SelectField path="background" label="background" options={backgroundOptions} />
    </>
  );
}

function VideoHeroEditor() {
  return (
    <>
      <p className="muted m-0 text-[14px]">
        The video never plays by itself: shoppers press play. Nothing shows until a video is added.
      </p>
      <Eyebrow />
      <HeadingField path="heading" label="heading" />
      <TextField path="body" label="paragraph (optional)" multiline rows={2} />
      <OptionalLinkField
        path="cta"
        label="button"
        fallback={{ label: 'shop now', href: '/shop' }}
      />
      <VideoField path="video" label="video" />
      <TextField
        path="videoLabel"
        label="what the video shows"
        hint="For screen readers, e.g. “a gift box being wrapped”."
      />
      <ImageField path="poster" label="still before play (optional, else the first frame)" />
      <ImageField path="mobilePoster" label="still on phones (optional)" />
    </>
  );
}

function BundlesEditor() {
  return (
    <>
      <Eyebrow />
      <HeadingField path="heading" label="heading" />
      <ProductSlugsField path="slugs" label="bundles to show (empty = the ready hampers)" max={8} />
      <OptionalLinkField
        path="viewAll"
        label="“view all” link"
        fallback={{ label: 'shop hampers', href: '/shop/hampers' }}
      />
    </>
  );
}

function MinRating() {
  const d = useDraft();
  return (
    <Select<string>
      label="stars at least"
      value={d.get('minRating') === 5 ? '5' : '4'}
      options={[
        { value: '4', label: '4 stars' },
        { value: '5', label: '5 stars' },
      ]}
      onValueChange={(v) => {
        d.set('minRating', Number(v));
      }}
    />
  );
}

function TestimonialsEditor() {
  return (
    <>
      <p className="muted m-0 text-[14px]">
        Shows approved reviews only, newest first, with the reviewer’s first name. Nothing shows
        until there are some.
      </p>
      <Eyebrow />
      <HeadingField path="heading" label="heading" />
      <Row>
        <MinRating />
        <NumberField path="limit" label="how many reviews" min={3} max={9} />
      </Row>
    </>
  );
}

/** One form per section type. */
export const SECTION_EDITORS: Readonly<Record<SectionType, () => ReactNode>> = {
  hero: () => <HeroEditor />,
  categories: () => <CategoriesEditor />,
  newArrivals: () => <NewArrivalsEditor />,
  aesthetics: () => <AestheticsEditor />,
  trending: () => <TrendingEditor />,
  hampers: () => <HampersEditor />,
  look: () => <LookEditor />,
  studio: () => <StudioEditor />,
  customisation: () => <CustomisationEditor />,
  instagram: () => <InstagramEditor />,
  newsletter: () => <NewsletterEditor />,
  splitBanner: () => <SplitBannerEditor />,
  promoImage: () => <PromoImageEditor />,
  productGrid: () => <ProductGridEditor />,
  categoryCarousel: () => <CategoryCarouselEditor />,
  faq: () => <FaqEditor />,
  trustBadges: () => <TrustBadgesEditor />,
  countdown: () => <CountdownEditor />,
  videoHero: () => <VideoHeroEditor />,
  bundles: () => <BundlesEditor />,
  testimonials: () => <TestimonialsEditor />,
};
