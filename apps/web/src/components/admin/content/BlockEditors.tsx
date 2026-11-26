'use client';

import {
  FINDER_BUDGETS,
  FINDER_OCCASIONS,
  FINDER_VIBES,
  POLICY_SLUGS,
  type ContentNavColumn,
} from '@bb/shared';
import { Checkbox } from '@/components/ui/Checkbox';
import { POLICY_META } from '@/lib/policies';
import { useCatalogOptions } from './catalog-options';
import {
  Group,
  HeadingField,
  ImageField,
  LinkField,
  ListField,
  ParagraphsField,
  Row,
  StringListField,
  SwitchField,
  TextField,
  useDraft,
} from './fields';

const linkName = (item: unknown, fallback: string) =>
  typeof item === 'object' && item !== null && 'label' in item && typeof item.label === 'string'
    ? item.label || fallback
    : fallback;

// ---------- announcement bar ----------

export function AnnouncementsEditor() {
  return (
    <>
      <Group
        title="placeholders"
        intro="These fill in from the live checkout rules and store info, so amounts never go out of date. A message whose amount is switched off (say, no prepaid saving) hides itself."
      >
        <ul className="m-0 grid gap-1 p-0 pl-5 text-[14px]">
          <li>
            <code>{'{freeShipping}'}</code> free-shipping threshold, e.g. ₹799
          </li>
          <li>
            <code>{'{prepaidSaving}'}</code> the saving for paying online, e.g. ₹50
          </li>
          <li>
            <code>{'{giftWrap}'}</code> the gift wrap price, or “free”
          </li>
          <li>
            <code>{'{dropSchedule}'}</code> the drop schedule from store info
          </li>
        </ul>
      </Group>
      <Group title="messages (desktop)" intro="They scroll along the top of every page.">
        <ListField
          path="messages"
          label="messages"
          max={8}
          itemLabel={(i) => `message ${String(i + 1)}`}
          newItem={() => ({ text: 'new message', href: null, enabled: true })}
          render={(p) => (
            <>
              <TextField path={`${p}.text`} label="text" />
              <MessageLink path={`${p}.href`} />
              <SwitchField path={`${p}.enabled`} label="show this message" />
            </>
          )}
        />
      </Group>
      <Group title="phones" intro="Phones show one short line instead. Separate parts with “ · ”.">
        <TextField path="short" label="short line" />
      </Group>
    </>
  );
}

function MessageLink({ path }: { path: string }) {
  const d = useDraft();
  const v = d.get(path);
  const on = typeof v === 'string';
  return (
    <div className="flex flex-col gap-3">
      <Checkbox
        checked={on}
        onCheckedChange={(checked) => {
          d.set(path, checked ? '/shop' : null);
        }}
        label="link this message to a page"
      />
      {on ? <TextField path={path} label="goes to" hint="e.g. /shop/tumblers" /> : null}
    </div>
  );
}

// ---------- menus & footer ----------

function LinksList({ path, label, max }: { path: string; label: string; max: number }) {
  return (
    <ListField
      path={path}
      label={label}
      max={max}
      itemLabel={(i, item) => linkName(item, `link ${String(i + 1)}`)}
      newItem={() => ({ label: 'new link', href: '/shop', accent: false })}
      render={(p) => (
        <>
          <Row>
            <TextField path={`${p}.label`} label="text" />
            <TextField path={`${p}.href`} label="goes to" />
          </Row>
          <SwitchField path={`${p}.accent`} label="highlight in rose" />
        </>
      )}
    />
  );
}

function ColumnsList({ path, label, max }: { path: string; label: string; max: number }) {
  return (
    <ListField
      path={path}
      label={label}
      max={max}
      itemLabel={(i, item) =>
        typeof item === 'object' && item !== null && 'title' in item
          ? (item as ContentNavColumn).title || `column ${String(i + 1)}`
          : `column ${String(i + 1)}`
      }
      newItem={() => ({
        title: 'new column',
        links: [{ label: 'shop all', href: '/shop', accent: false }],
      })}
      render={(p) => (
        <>
          <TextField path={`${p}.title`} label="column title" />
          <LinksList path={`${p}.links`} label="links" max={10} />
        </>
      )}
    />
  );
}

export function NavigationEditor() {
  return (
    <>
      <Group
        title="header menu (desktop)"
        intro="Links to policies that aren’t published are hidden automatically. A link labelled “shop” opens the mega menu."
      >
        <LinksList path="main" label="links" max={7} />
      </Group>
      <Group title="shop mega menu">
        <ColumnsList path="mega" label="columns" max={4} />
        <SwitchField path="megaPromo.enabled" label="show the promo tile" />
        <TextField path="megaPromo.eyebrow" label="promo: small line" />
        <HeadingField path="megaPromo.heading" label="promo heading" />
        <LinkField path="megaPromo.link" label="promo link" />
      </Group>
      <Group title="phone menu">
        <LinksList path="mobile" label="links" max={14} />
      </Group>
      <Group title="footer">
        <TextField path="footerBlurb" label="short brand line" multiline rows={2} />
        <ColumnsList path="footer" label="columns" max={5} />
        <TextField path="footerNote" label="line after © blush & bae" />
        <TextField path="footerPayments" label="payment methods line" />
      </Group>
      <Group title="search" intro="Ideas shown when the search box is empty or finds nothing.">
        <StringListField path="trendingSearches" label="search ideas" itemName="idea" max={8} />
      </Group>
    </>
  );
}

// ---------- store info ----------

export function StoreEditor() {
  return (
    <>
      <Group
        title="brand"
        intro="Only fill in what’s true and final. Anything left empty is simply not shown."
      >
        <TextField path="tagline" label="tagline" />
        <Row>
          <TextField path="instagramHandle" label="instagram handle" />
          <TextField path="instagramUrl" label="instagram link" />
        </Row>
        <Row>
          <TextField path="dropSchedule" label="drop schedule" hint="e.g. every friday, 7 pm" />
          <TextField path="dispatchPromise" label="dispatch promise" hint="e.g. ships in 24 hrs" />
        </Row>
      </Group>
      <Group title="contact">
        <Row>
          <TextField
            path="whatsappNumber"
            label="whatsapp number"
            hint="digits with country code, e.g. 919876543210"
          />
          <TextField path="whatsappHours" label="whatsapp hours" hint="e.g. 10 am – 10 pm" />
        </Row>
        <Row>
          <TextField path="supportEmail" label="support email" />
          <TextField path="supportPhone" label="support phone" />
        </Row>
      </Group>
      <Group title="store" intro="With an address, the home page shows a “come say hi” card.">
        <TextField path="storeAddress" label="store address" multiline rows={2} />
        <Row>
          <TextField path="storeHours" label="opening hours" />
          <TextField path="mapsUrl" label="google maps link" />
        </Row>
      </Group>
      <Group title="legal" intro="Shown on the contact page. Indian e-commerce rules need these.">
        <TextField path="businessName" label="registered business name" />
        <Row>
          <TextField path="gstin" label="GSTIN" />
          <TextField path="grievanceOfficer" label="grievance officer (name and email)" />
        </Row>
      </Group>
    </>
  );
}

// ---------- pages & policies ----------

export function PagesEditor() {
  return (
    <>
      <Group title="our story (/about)">
        <TextField path="about.eyebrow" label="small line above" />
        <HeadingField path="about.heading" label="heading" />
        <TextField path="about.intro" label="first paragraph" multiline />
        <ParagraphsField path="about.story" label="the story" />
      </Group>
      <Group title="contact page">
        <TextField path="contact.eyebrow" label="small line above" />
        <HeadingField path="contact.heading" label="heading" />
        <TextField path="contact.intro" label="intro" multiline rows={2} />
      </Group>
      {POLICY_SLUGS.map((s) => (
        <Group
          key={s}
          title={`policy: ${POLICY_META[s].label}`}
          intro={
            s === 'shipping' || s === 'cod'
              ? 'The page always lists the live checkout rules; add anything else below.'
              : 'The page appears once it has text and is switched on.'
          }
        >
          <SwitchField path={`policies.${s}.published`} label="published" />
          <ParagraphsField path={`policies.${s}.paragraphs`} label="text" rows={10} />
        </Group>
      ))}
      <Group title="product page lines" intro="Short lines under the buttons. Empty = not shown.">
        <TextField
          path="productLines.personalisedReturns"
          label="personalised items"
          hint="e.g. Personalised items can’t be returned, only replaced if damaged."
        />
        <TextField
          path="productLines.damagedReplacement"
          label="after the delivery check"
          hint="e.g. replacement if it arrives damaged"
        />
      </Group>
    </>
  );
}

// ---------- category pages ----------

const NEW_TIP = {
  eyebrow: 'styling tip',
  plain: 'pair it with',
  script: 'a bow',
  sub: '',
  href: '/shop',
  cta: 'shop the look',
};

function CategoryPage({ slug, name }: { slug: string; name: string }) {
  const d = useDraft();
  const base = `pages.${slug}`;
  const hasTip = d.get(`${base}.tip`) !== null && d.get(`${base}.tip`) !== undefined;
  return (
    <Group title={name}>
      <TextField path={`${base}.intro`} label="intro line" multiline rows={2} />
      <Checkbox
        checked={hasTip}
        onCheckedChange={(checked) => {
          d.set(`${base}.tip`, checked ? NEW_TIP : null);
        }}
        label="show a styling tip tile in the grid"
      />
      {hasTip ? (
        <>
          <TextField path={`${base}.tip.eyebrow`} label="small line" />
          <Row>
            <TextField path={`${base}.tip.plain`} label="words before" />
            <TextField path={`${base}.tip.script`} label="script word" />
          </Row>
          <TextField path={`${base}.tip.sub`} label="detail" />
          <Row>
            <TextField path={`${base}.tip.cta`} label="link text" />
            <TextField path={`${base}.tip.href`} label="goes to" />
          </Row>
        </>
      ) : null}
    </Group>
  );
}

export function CategoriesEditor() {
  const { categories } = useCatalogOptions();
  const d = useDraft();
  const pages = d.get('pages');
  const known = typeof pages === 'object' && pages !== null ? Object.keys(pages) : [];
  // Every category in the shop, plus any saved page whose category was since renamed.
  const list = [
    ...categories.map((c) => ({ slug: c.slug, name: c.name })),
    ...known
      .filter((s) => !categories.some((c) => c.slug === s))
      .map((s) => ({ slug: s, name: s })),
  ];
  return (
    <>
      {categories.length === 0 ? <p className="muted m-0">Loading categories…</p> : null}
      {list.map((c) => (
        <CategorySection key={c.slug} slug={c.slug} name={c.name} />
      ))}
    </>
  );
}

/** Makes sure the category has a page entry before its fields bind to it. */
function CategorySection({ slug, name }: { slug: string; name: string }) {
  const d = useDraft();
  if (d.get(`pages.${slug}`) === undefined) {
    return (
      <Group title={name}>
        <button
          type="button"
          className="btn btn-line btn-sm w-fit"
          onClick={() => {
            d.set(`pages.${slug}`, { intro: '', tip: null });
          }}
        >
          add an intro for {name}
        </button>
      </Group>
    );
  }
  return <CategoryPage slug={slug} name={name} />;
}

// ---------- gifting studio ----------

export function GiftingEditor() {
  return (
    <>
      <Group
        title="studio header"
        intro="Shown above build a box, ready bundles and the gift finder."
      >
        <TextField path="studio.eyebrow" label="small line above" />
        <HeadingField path="studio.heading" label="heading" />
      </Group>
      <Group
        title="gift finder"
        intro="The questions and answer labels. Which products each answer matches stays with the product tags."
      >
        <HeadingField path="finder.occasion" label="question 1" />
        <Row>
          {FINDER_OCCASIONS.map((o) => (
            <TextField key={o} path={`finder.occasions.${o}`} label={`answer: ${o}`} />
          ))}
        </Row>
        <HeadingField path="finder.vibe" label="question 2" />
        <Row>
          {FINDER_VIBES.map((v) => (
            <TextField key={v} path={`finder.vibes.${v}`} label={`answer: ${v}`} />
          ))}
        </Row>
        <HeadingField path="finder.budget" label="question 3" />
        <Row>
          {FINDER_BUDGETS.map((b) => (
            <TextField
              key={b}
              path={`finder.budgets.${b}`}
              label={`answer: ${b.replace('_', ' ')}`}
            />
          ))}
        </Row>
      </Group>
    </>
  );
}

// ---------- search & sharing ----------

export function SeoEditor() {
  return (
    <Group
      title="search & sharing"
      intro="Used when a page has no title of its own, and for link previews on WhatsApp and Instagram."
    >
      <TextField path="title" label="site title" hint="around 50–60 characters" />
      <TextField
        path="description"
        label="description"
        multiline
        rows={3}
        hint="around 150 characters"
      />
      <ImageField path="shareImage" label="share image (1200 × 630)" />
    </Group>
  );
}
