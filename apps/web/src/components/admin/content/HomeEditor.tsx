'use client';

import { CONTENT_TONES, HOME_SECTION_LABELS, type HomeSectionId } from '@bb/shared';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Input } from '@/components/ui/Field';
import { Switch } from '@/components/ui/Switch';
import { ProductSlugsField, useCatalogOptions } from './catalog-options';
import {
  fieldId,
  Group,
  HeadingField,
  ImageField,
  LinkField,
  ListField,
  OptionalLinkField,
  Row,
  SelectField,
  StringListField,
  SwitchField,
  TextField,
  useDraft,
} from './fields';

const TONE_LABELS: Record<(typeof CONTENT_TONES)[number], string> = {
  blush: 'blush',
  t2: 'petal',
  t3: 'rose tint',
  t4: 'warm tint',
  dark: 'deep rose (light text)',
};

/** The order and visibility of the home sections. */
function SectionOrder() {
  const d = useDraft();
  const raw = d.get('sections');
  const sections = Array.isArray(raw) ? (raw as { id: HomeSectionId; visible: boolean }[]) : [];
  const move = (i: number, dir: -1 | 1) => {
    const next = [...sections];
    const a = next[i];
    const b = next[i + dir];
    if (!a || !b) return;
    next[i] = b;
    next[i + dir] = a;
    d.set('sections', next);
  };
  return (
    <ol
      id={fieldId('sections')}
      tabIndex={-1}
      className="m-0 flex list-none flex-col gap-2 p-0"
      aria-label="Home sections in order"
    >
      {sections.map((s, i) => {
        const name = HOME_SECTION_LABELS[s.id];
        return (
          <li
            key={s.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-blush/60 px-4 py-2"
          >
            <span className="text-[14px]">
              <span className="muted mr-2">{i + 1}.</span>
              {name}
            </span>
            <span className="flex items-center gap-1">
              <Switch
                checked={s.visible}
                onCheckedChange={(v) => {
                  d.set(`sections.${String(i)}.visible`, v);
                }}
                label={<span className="sr-only">show {name}</span>}
              />
              <button
                type="button"
                className="ico size-11"
                aria-label={`Move ${name} up`}
                disabled={i === 0}
                onClick={() => {
                  move(i, -1);
                }}
              >
                <ArrowUp aria-hidden size={16} strokeWidth={1.6} />
              </button>
              <button
                type="button"
                className="ico size-11"
                aria-label={`Move ${name} down`}
                disabled={i === sections.length - 1}
                onClick={() => {
                  move(i, 1);
                }}
              >
                <ArrowDown aria-hidden size={16} strokeWidth={1.6} />
              </button>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

const JUMPS = [
  ['hero', 'hero'],
  ['order', 'sections & order'],
  ['categories', 'categories'],
  ['new', 'new arrivals'],
  ['era', 'pick your era'],
  ['trending', 'trending tabs'],
  ['hampers', 'hampers band'],
  ['look', 'shop the look'],
  ['studio', 'studio promo'],
  ['custom', 'make it hers'],
  ['ig', 'instagram'],
  ['bae', 'bae list'],
] as const;

export function HomeEditor() {
  const { categories, collections } = useCatalogOptions();
  const d = useDraft();
  const collectionOptions = collections.map((c) => ({ value: c.slug, label: c.title }));
  const chipsMode = d.get('hero.chips.mode');

  return (
    <>
      <nav aria-label="Home sections" className="flex flex-wrap gap-2">
        {JUMPS.map(([id, label]) => (
          <a key={id} href={`#${id}`} className="chip h-9 px-3 text-[13px]">
            {label}
          </a>
        ))}
      </nav>

      <Group
        id="hero"
        title="hero"
        intro="The big first screen. The headline is the page’s main heading."
      >
        <TextField path="hero.eyebrow" label="small line above the headline" />
        <Row>
          <TextField path="hero.lineOne" label="headline, first line" />
          <TextField path="hero.lineTwo" label="headline, word before the script word" />
        </Row>
        <Row>
          <TextField path="hero.script" label="script word" hint="shown large in the script font" />
          <TextField path="hero.tagline" label="smaller line under the headline" />
        </Row>
        <TextField path="hero.body" label="paragraph (desktop)" multiline />
        <LinkField path="hero.primary" label="main button" />
        <SwitchField path="hero.secondary.enabled" label="show a second button" />
        {d.get('hero.secondary.enabled') === true ? (
          <>
            <LinkField path="hero.secondary" label="second button" />
            <TextField
              path="hero.secondary.shortLabel"
              label="second button, short text for phones"
            />
          </>
        ) : null}
        <StringListField
          path="hero.trust"
          label="trust line items"
          itemName="item"
          max={4}
          hint="Short promises under the buttons, e.g. “ships in 24 hrs”. Only add what’s true."
        />
        <SelectField
          path="hero.chips.mode"
          label="product chips on the picture"
          options={[
            { value: 'newest', label: 'the two newest products' },
            { value: 'pick', label: 'two products I pick' },
            { value: 'off', label: 'none' },
          ]}
        />
        {chipsMode === 'pick' ? (
          <ProductSlugsField path="hero.chips.slugs" label="products for the chips" max={2} />
        ) : null}
        <SwitchField path="hero.note.enabled" label="show the handwritten note" />
        {d.get('hero.note.enabled') === true ? (
          <TextField
            path="hero.note.text"
            label="handwritten note"
            hint="{dropSchedule} fills in the drop schedule from store info."
          />
        ) : null}
        <ImageField path="hero.image" label="hero picture" required />
        <TextField
          path="hero.imageAlt"
          label="picture description"
          hint="For screen readers: say what the picture shows."
        />
      </Group>

      <Group
        id="order"
        title="sections & order"
        intro="Switch sections on or off and move them. The hero always comes first."
      >
        <SectionOrder />
      </Group>

      <Group id="categories" title="shop by category">
        <TextField path="categories.eyebrow" label="small line above" />
        <HeadingField path="categories.heading" label="heading" />
        <ListField
          path="categories.slugs"
          label="categories to show"
          hint="Leave empty to show the first seven in their admin order."
          max={7}
          itemLabel={(i) => `category ${String(i + 1)}`}
          newItem={() => categories[0]?.slug ?? ''}
          render={(p) => (
            <SelectField
              path={p}
              label="category"
              options={categories.map((c) => ({ value: c.slug, label: c.name }))}
            />
          )}
        />
      </Group>

      <Group id="new" title="new arrivals rail">
        <TextField path="newArrivals.eyebrow" label="small line above" />
        <HeadingField path="newArrivals.heading" label="heading" />
        <SelectField
          path="newArrivals.collectionSlug"
          label="products shown"
          nullLabel="the newest products"
          options={collectionOptions}
        />
        <LinkField path="newArrivals.viewAll" label="“view all” link" />
      </Group>

      <Group
        id="era"
        title="pick your era"
        intro="Up to four collections. The first is the tall arch."
      >
        <TextField path="aesthetics.eyebrow" label="small line above" />
        <HeadingField path="aesthetics.heading" label="heading" />
        <TextField path="aesthetics.intro" label="short paragraph (desktop)" multiline rows={2} />
        <ListField
          path="aesthetics.tiles"
          label="tiles"
          min={1}
          max={4}
          itemLabel={(i) => `tile ${String(i + 1)}`}
          newItem={() => ({
            collectionSlug: collections[0]?.slug ?? '',
            plain: 'new tile',
            script: '',
            tone: 'blush',
            image: null,
          })}
          render={(p) => (
            <>
              <SelectField
                path={`${p}.collectionSlug`}
                label="collection"
                options={collectionOptions}
              />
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
      </Group>

      <Group
        id="trending"
        title="what everyone’s adding"
        intro="The products come from the shop itself."
      >
        <HeadingField path="trending.heading" label="heading" />
        <Row>
          <TextField path="trending.tabs.trending" label="first tab" />
          <TextField path="trending.tabs.bestsellers" label="second tab" />
        </Row>
        <TextField path="trending.tabs.gifts" label="third tab" />
        <LinkField path="trending.viewAll" label="“view all” link (phones)" />
      </Group>

      <Group id="hampers" title="hampers band" intro="Shows the three newest hampers.">
        <TextField path="hampers.eyebrow" label="small line above" />
        <HeadingField path="hampers.heading" label="heading" />
        <TextField path="hampers.body" label="paragraph (desktop)" multiline rows={2} />
        <LinkField path="hampers.primary" label="main button" />
        <OptionalLinkField
          path="hampers.secondary"
          label="second button"
          fallback={{ label: 'build your own', href: '/gifting/build' }}
        />
      </Group>

      <Group
        id="look"
        title="shop the look"
        intro="The look photo is the collection’s hero image; its first three products get the numbered spots."
      >
        <TextField path="look.eyebrow" label="small line above" />
        <SelectField path="look.collectionSlug" label="collection" options={collectionOptions} />
        {[0, 1, 2].map((i) => (
          <Row key={i}>
            <NumberField
              path={`look.spots.${String(i)}.x`}
              label={`spot ${String(i + 1)}: across (%)`}
            />
            <NumberField
              path={`look.spots.${String(i)}.y`}
              label={`spot ${String(i + 1)}: down (%)`}
            />
          </Row>
        ))}
      </Group>

      <Group id="studio" title="gifting studio promo">
        <TextField path="studio.eyebrow" label="small line above" />
        <HeadingField path="studio.heading" label="heading" />
        {[0, 1, 2].map((i) => (
          <fieldset key={i} className="m-0 flex flex-col gap-3 border-0 p-0">
            <legend className="field-label p-0">step {i + 1}</legend>
            <Row>
              <TextField path={`studio.steps.${String(i)}.title`} label="title" />
              <TextField path={`studio.steps.${String(i)}.short`} label="short title (phones)" />
            </Row>
            <TextField path={`studio.steps.${String(i)}.sub`} label="detail" />
          </fieldset>
        ))}
        <TextField path="studio.note" label="handwritten gift note on the box" />
        <LinkField path="studio.primary" label="main button" />
        <OptionalLinkField
          path="studio.secondary"
          label="second button"
          fallback={{ label: 'gift finder quiz', href: '/gifting/finder' }}
        />
      </Group>

      <Group
        id="custom"
        title="make it hers + visit the store"
        intro="The store card shows only once the store address is filled in (store info)."
      >
        <TextField path="customisation.eyebrow" label="small line above" />
        <HeadingField path="customisation.heading" label="heading" />
        <TextField path="customisation.body" label="paragraph (desktop)" multiline rows={2} />
        <LinkField path="customisation.cta" label="button" />
        <ImageField path="customisation.image" label="photo (optional)" />
        <TextField
          path="customisation.sampleName"
          label="sample name on the placeholder"
          hint="Shown only while there’s no photo."
        />
        <TextField path="customisation.storeEyebrow" label="store card: small line" />
        <HeadingField path="customisation.storeHeading" label="store card heading" />
        <ImageField path="customisation.storeImage" label="store photo (optional)" />
      </Group>

      <Group id="ig" title="instagram grid" intro="The handle and link come from store info.">
        <TextField path="instagram.eyebrow" label="small line above" />
        <HeadingField path="instagram.heading" label="heading" />
        <ListField
          path="instagram.images"
          label="photos"
          max={6}
          itemLabel={(i) => `photo ${String(i + 1)}`}
          newItem={() => ''}
          render={(p, i) => <ImageField path={p} label={`photo ${String(i + 1)}`} required />}
        />
      </Group>

      <Group
        id="bae"
        title="the bae list"
        intro="With a live first-order coupon, the heading names its discount instead."
      >
        <TextField path="newsletter.eyebrow" label="small line above" />
        <HeadingField path="newsletter.heading" label="heading" />
        <TextField path="newsletter.body" label="paragraph (desktop)" multiline rows={2} />
        <TextField path="newsletter.success" label="message after signing up" />
      </Group>
    </>
  );
}

function NumberField({ path, label }: { path: string; label: string }) {
  const d = useDraft();
  const v = d.get(path);
  return (
    <Input
      id={fieldId(path)}
      label={label}
      type="number"
      min={5}
      max={95}
      inputMode="numeric"
      value={typeof v === 'number' ? String(v) : ''}
      error={d.error(path)}
      onChange={(e) => {
        const n = Number(e.target.value);
        if (e.target.value !== '' && Number.isFinite(n)) d.set(path, n);
      }}
    />
  );
}
