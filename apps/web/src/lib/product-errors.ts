/**
 * Turns the product form's field errors into a readable list ("option 2 MRP: MRP must be at or
 * above the price"), each pointing at the element to jump to, so "please fix the highlighted
 * fields" always says which fields.
 */
import type { FieldErrors } from './forms';

export interface ErrorItem {
  /** The error path, e.g. "variants.1.mrp". */
  key: string;
  /** What the admin sees, e.g. "option 2 · MRP". */
  label: string;
  message: string;
  /** Element id to jump to; null when the form has no field for it. */
  target: string | null;
}

/** List errors ("tags.3", "images.0") are shown once, on the list's own field. */
const LIST_ITEM =
  /^(tags|images|videos|bundle\.occasions|personalisation\.fonts|relations\.(?:related|complete_set))\.\d+$/;

export function collapseListErrors(errors: FieldErrors): FieldErrors {
  const out: FieldErrors = {};
  for (const [key, message] of Object.entries(errors)) {
    if (message === undefined) continue;
    const m = LIST_ITEM.exec(key);
    const k = m?.[1] ?? key;
    out[k] ??= message;
  }
  return out;
}

/** Fields in the order the product editor shows them. */
const PRODUCT_FIELDS: readonly (readonly [key: string, label: string, target: string])[] = [
  ['name', 'name', 'p-name'],
  ['slug', 'slug (web address)', 'p-slug'],
  ['categoryId', 'category', 'p-category'],
  ['status', 'status', 'p-status'],
  ['brand', 'brand', 'p-brand'],
  ['shortDescription', 'short description', 'p-short'],
  ['description', 'description', 'p-desc'],
  ['details', 'details & care', 'p-details'],
  ['tags', 'tags', 'p-tags'],
  ['giftItemCategory', 'gift box category', 'p-gift-category'],
  ['images', 'photos', 'p-images'],
  ['videos', 'videos', 'p-videos'],
  ['personalisation', 'personalisation', 'pz-title'],
  ['personalisation.label', 'personalisation · field label', 'pz-label'],
  ['personalisation.maxLength', 'personalisation · max characters', 'pz-max'],
  ['personalisation.fonts', 'personalisation · fonts', 'pz-fonts'],
  ['bundle', 'ready bundle', 'bundle-title'],
  ['bundle.occasions', 'ready bundle · occasions', 'bundle-occasions'],
  ['bundle.inside', 'ready bundle · what’s inside', 'bundle-inside'],
  ['specs', 'specifications', 'specs-title'],
  ['relations', 'recommended with it', 'relations-title'],
  ['relations.related', 'recommended with it · related', 'relations-title'],
  ['relations.complete_set', 'recommended with it · complete the set', 'relations-title'],
  ['seoTitle', 'search title', 'seo-title-input'],
  ['seoDescription', 'search description', 'seo-description-input'],
  ['variants', 'variants', 'variants-title'],
];

const VARIANT_FIELDS: Readonly<Record<string, readonly [label: string, idPrefix: string]>> = {
  name: ['option name', 'v-name'],
  sku: ['SKU', 'v-sku'],
  price: ['price', 'v-price'],
  mrp: ['MRP', 'v-mrp'],
  stock: ['stock', 'v-stock'],
  swatchHex: ['swatch colour', 'v-hex'],
};

const SPEC_FIELDS: Readonly<Record<string, readonly [label: string, idPrefix: string]>> = {
  label: ['name', 'spec-label'],
  value: ['value', 'spec-value'],
};

/** Every error of the product editor, in form order. Keys are the rows' draft keys. */
export function productErrorItems(
  errors: FieldErrors,
  rows: { variantKeys: readonly string[]; specKeys: readonly string[] },
): ErrorItem[] {
  const items: ErrorItem[] = [];
  const seen = new Set<string>();
  const push = (key: string, label: string, target: string | null) => {
    const message = errors[key];
    if (message === undefined || seen.has(key)) return;
    seen.add(key);
    items.push({ key, label, message, target });
  };

  for (const [key, label, target] of PRODUCT_FIELDS) {
    push(key, label, target);
    if (key === 'specs') {
      rows.specKeys.forEach((rowKey, i) => {
        for (const [field, [fieldLabel, prefix]] of Object.entries(SPEC_FIELDS)) {
          push(
            `specs.${String(i)}.${field}`,
            `specification ${String(i + 1)} · ${fieldLabel}`,
            `${prefix}-${rowKey}`,
          );
        }
      });
    }
    if (key === 'variants') {
      rows.variantKeys.forEach((rowKey, i) => {
        for (const [field, [fieldLabel, prefix]] of Object.entries(VARIANT_FIELDS)) {
          push(
            `variants.${String(i)}.${field}`,
            `option ${String(i + 1)} · ${fieldLabel}`,
            `${prefix}-${rowKey}`,
          );
        }
      });
    }
  }
  // Anything the form has no field for still gets listed, so nothing fails silently.
  for (const key of Object.keys(errors)) {
    push(key, key === '_' ? 'product' : key, null);
  }
  return items;
}

/** The quick-edit panel's errors: price, MRP and stock per option. */
export function quickEditErrorItems(
  errors: FieldErrors,
  rows: readonly { id: string; name: string }[],
): ErrorItem[] {
  const items: ErrorItem[] = [];
  const seen = new Set<string>();
  const push = (key: string, label: string, target: string | null) => {
    const message = errors[key];
    if (message === undefined || seen.has(key)) return;
    seen.add(key);
    items.push({ key, label, message, target });
  };
  push('status', 'status', 'q-status');
  rows.forEach((r, i) => {
    push(`variants.${String(i)}.price`, `${r.name} · price`, `q-price-${r.id}`);
    push(`variants.${String(i)}.mrp`, `${r.name} · MRP`, `q-mrp-${r.id}`);
    push(`variants.${String(i)}.stock`, `${r.name} · stock`, `q-stock-${r.id}`);
  });
  for (const key of Object.keys(errors)) push(key, key === '_' ? 'product' : key, null);
  return items;
}

/** Scrolls to a field and puts the cursor in it (or its first control). */
export function focusField(id: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  const control = el.matches('input, textarea, select, button, [tabindex]')
    ? el
    : el.querySelector<HTMLElement>('input, textarea, select, button, [tabindex]');
  el.scrollIntoView({ block: 'center' });
  control?.focus({ preventScroll: true });
}
