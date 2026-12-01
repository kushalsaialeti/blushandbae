'use client';

import {
  GIFT_ITEM_CATEGORIES,
  MEDIA_LIMITS,
  PERSONALISATION_FONTS,
  PRODUCT_STATUSES,
  productFormSchema,
  type AdminCategory,
  type AdminProduct,
  type PersonalisationConfig,
  type ProductStatus,
} from '@bb/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input, Textarea } from '@/components/ui/Field';
import { Select } from '@/components/ui/Select';
import { toast } from '@/components/ui/Toast';
import { api } from '@/lib/api';
import { apiErrors, zodErrors, type FieldErrors } from '@/lib/forms';
import { MediaField } from './MediaField';
import { RemoveProductDialog } from './RemoveProductDialog';
import { AdminPage, ErrorNote, Loading, RupeeInput, Table, Td, useAdminData } from './ui';

interface VariantDraft {
  key: string;
  id?: string;
  name: string;
  sku: string;
  price: number | null;
  mrp: number | null;
  stock: string;
  swatchHex: string;
  isActive: boolean;
}

interface Draft {
  name: string;
  slug: string;
  description: string;
  details: string;
  categoryId: string;
  tags: string;
  images: string[];
  videos: string[];
  status: ProductStatus;
  isNew: boolean;
  isFeatured: boolean;
  isBoxEligible: boolean;
  giftItemCategory: string;
  personalisation: PersonalisationConfig | null;
  seoTitle: string;
  seoDescription: string;
  /** Ready-bundle details: occasions as comma-separated text. */
  bundle: { occasions: string; inside: string } | null;
  variants: VariantDraft[];
}

let keySeq = 0;
const newKey = () => `v${(keySeq += 1)}`;

function emptyVariant(): VariantDraft {
  return {
    key: newKey(),
    name: 'default',
    sku: '',
    price: null,
    mrp: null,
    stock: '0',
    swatchHex: '',
    isActive: true,
  };
}

function toDraft(p: AdminProduct | null): Draft {
  if (!p) {
    return {
      name: '',
      slug: '',
      description: '',
      details: '',
      categoryId: '',
      tags: '',
      images: [],
      videos: [],
      status: 'draft',
      isNew: true,
      isFeatured: false,
      isBoxEligible: false,
      giftItemCategory: '',
      personalisation: null,
      seoTitle: '',
      seoDescription: '',
      bundle: null,
      variants: [emptyVariant()],
    };
  }
  return {
    name: p.name,
    slug: p.slug,
    description: p.description,
    details: p.details,
    categoryId: p.categoryId,
    tags: p.tags.join(', '),
    images: p.images,
    videos: p.videos,
    status: p.status,
    isNew: p.isNew,
    isFeatured: p.isFeatured,
    isBoxEligible: p.isBoxEligible,
    giftItemCategory: p.giftItemCategory ?? '',
    personalisation: p.personalisation,
    seoTitle: p.seoTitle ?? '',
    seoDescription: p.seoDescription ?? '',
    bundle: p.bundle ? { occasions: p.bundle.occasions.join(', '), inside: p.bundle.inside } : null,
    // Switched-off variants stay hidden here; saving without them keeps them off.
    variants: p.variants
      .filter((v) => v.isActive)
      .map((v) => ({
        key: newKey(),
        id: v.id,
        name: v.name,
        sku: v.sku,
        price: v.price,
        mrp: v.mrp,
        stock: String(v.stock),
        swatchHex: v.swatchHex ?? '',
        isActive: v.isActive,
      })),
  };
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);

function Editor({
  initial,
  categories,
}: {
  initial: AdminProduct | null;
  categories: AdminCategory[];
}) {
  const router = useRouter();
  const [d, setD] = useState<Draft>(() => toDraft(initial));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const set = (patch: Partial<Draft>) => {
    setD((s) => ({ ...s, ...patch }));
    setSaved(null);
  };
  const setVariant = (key: string, patch: Partial<VariantDraft>) => {
    set({ variants: d.variants.map((v) => (v.key === key ? { ...v, ...patch } : v)) });
  };

  const body = () => ({
    name: d.name,
    slug: d.slug,
    description: d.description,
    details: d.details,
    categoryId: d.categoryId,
    tags: d.tags
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean),
    images: d.images,
    videos: d.videos,
    status: d.status,
    isNew: d.isNew,
    isFeatured: d.isFeatured,
    isBoxEligible: d.isBoxEligible,
    giftItemCategory: d.isBoxEligible && d.giftItemCategory ? d.giftItemCategory : null,
    personalisation: d.personalisation,
    seoTitle: d.seoTitle.trim() === '' ? null : d.seoTitle.trim(),
    seoDescription: d.seoDescription.trim() === '' ? null : d.seoDescription.trim(),
    bundle: d.bundle
      ? {
          occasions: d.bundle.occasions
            .split(',')
            .map((o) => o.trim().toLowerCase())
            .filter(Boolean),
          inside: d.bundle.inside,
        }
      : null,
    variants: d.variants.map((v, i) => ({
      ...(v.id ? { id: v.id } : {}),
      name: v.name,
      sku: v.sku,
      price: v.price ?? 0,
      mrp: v.mrp ?? v.price ?? 0,
      stock: Number(v.stock) || 0,
      swatchHex: v.swatchHex.trim() ? v.swatchHex.trim() : null,
      isActive: v.isActive,
      sort: i,
    })),
  });

  const save = () => {
    setMessage(null);
    const parsed = productFormSchema.safeParse(body());
    if (!parsed.success) {
      setErrors(zodErrors(parsed.error));
      setMessage('Please fix the highlighted fields.');
      return;
    }
    setErrors({});
    setBusy(true);
    const req = initial
      ? api.put<{ product: AdminProduct }>(`/admin/products/${initial.id}`, parsed.data)
      : api.post<{ product: AdminProduct }>('/admin/products', parsed.data);
    req
      .then(({ product }) => {
        if (!initial) {
          router.replace(`/admin/products/${product.id}`);
          return;
        }
        setD(toDraft(product));
        setSaved('Saved. The shop shows changes within a minute.');
      })
      .catch((err: unknown) => {
        const { fields, message: m } = apiErrors(err);
        setErrors(fields);
        setMessage(m ?? 'Please fix the highlighted fields.');
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const pz = d.personalisation;
  return (
    <AdminPage
      title={initial ? `edit: ${initial.name}` : 'new product'}
      actions={
        <>
          <Link href="/admin/products" className="btn btn-line btn-sm">
            all products
          </Link>
          {initial && d.status === 'active' ? (
            <Link
              href={`/products/${initial.slug}`}
              className="btn btn-line btn-sm"
              target="_blank"
              rel="noopener"
            >
              view in shop<span className="sr-only"> (opens in a new tab)</span>
            </Link>
          ) : null}
        </>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <ErrorNote message={message} />
        <section className="grid gap-4 md:grid-cols-2" aria-label="Details">
          <Input
            id="p-name"
            label="name"
            value={d.name}
            error={errors.name}
            onChange={(e) => {
              const name = e.target.value;
              set({
                name,
                ...(initial || d.slug !== slugify(d.name) ? {} : { slug: slugify(name) }),
              });
            }}
          />
          <Input
            id="p-slug"
            label="slug (web address)"
            value={d.slug}
            error={errors.slug}
            hint={`/products/${d.slug || '…'}`}
            onChange={(e) => {
              set({ slug: e.target.value });
            }}
          />
          <Select
            label="category"
            value={d.categoryId || 'none'}
            error={errors.categoryId}
            onValueChange={(v) => {
              set({ categoryId: v === 'none' ? '' : v });
            }}
            options={[
              { value: 'none', label: 'pick a category' },
              ...categories.map((c) => ({ value: c.id, label: c.name })),
            ]}
          />
          <Select
            label="status"
            value={d.status}
            onValueChange={(v) => {
              set({ status: v });
            }}
            options={PRODUCT_STATUSES.map((s) => ({ value: s, label: s }))}
          />
          <Textarea
            id="p-desc"
            label="description"
            wrapperClassName="md:col-span-2"
            className="min-h-[100px] rounded-[18px] py-3"
            value={d.description}
            error={errors.description}
            onChange={(e) => {
              set({ description: e.target.value });
            }}
          />
          <Textarea
            id="p-details"
            label="details & care"
            wrapperClassName="md:col-span-2"
            className="min-h-[80px] rounded-[18px] py-3"
            value={d.details}
            onChange={(e) => {
              set({ details: e.target.value });
            }}
          />
          <Input
            id="p-tags"
            label="tags (comma separated)"
            wrapperClassName="md:col-span-2"
            value={d.tags}
            error={errors.tags}
            hint="used for filters and search, e.g. earrings, pearl, coquette, bestseller"
            onChange={(e) => {
              set({ tags: e.target.value });
            }}
          />
          <div className="flex flex-wrap gap-6 md:col-span-2">
            <Checkbox
              checked={d.isNew}
              onCheckedChange={(v) => {
                set({ isNew: v });
              }}
              label="new in"
            />
            <Checkbox
              checked={d.isFeatured}
              onCheckedChange={(v) => {
                set({ isFeatured: v });
              }}
              label="featured"
            />
            <Checkbox
              checked={d.isBoxEligible}
              onCheckedChange={(v) => {
                set({ isBoxEligible: v });
              }}
              label="can go in a gift box"
            />
          </div>
          {d.isBoxEligible ? (
            <Select
              label="gift box category"
              value={d.giftItemCategory || 'none'}
              error={errors.giftItemCategory}
              onValueChange={(v) => {
                set({ giftItemCategory: v === 'none' ? '' : v });
              }}
              options={[
                { value: 'none', label: 'pick one' },
                ...GIFT_ITEM_CATEGORIES.map((c) => ({ value: c, label: c })),
              ]}
            />
          ) : null}
        </section>

        <MediaField
          label="photos (the first is the main one)"
          folder="products"
          value={d.images}
          onChange={(images) => {
            set({ images });
          }}
        />
        {errors.images ? <p className="field-error">{errors.images}</p> : null}

        <MediaField
          label="videos (shown after the photos)"
          folder="products"
          kind="video"
          max={MEDIA_LIMITS.productVideos}
          value={d.videos}
          onChange={(videos) => {
            set({ videos });
          }}
        />
        {errors.videos ? <p className="field-error">{errors.videos}</p> : null}

        <section
          aria-labelledby="pz-title"
          className="flex flex-col gap-3 rounded-[18px] border border-line p-4"
        >
          <h2 id="pz-title" className="m-0 text-[16px] font-medium">
            personalisation
          </h2>
          <Checkbox
            checked={pz !== null}
            onCheckedChange={(on) => {
              set({
                personalisation: on
                  ? { label: 'add her name', maxLength: 12, fonts: ['script', 'clean', 'cute'] }
                  : null,
              });
            }}
            label="shoppers add a name to print"
          />
          {pz ? (
            <div className="grid gap-3 md:grid-cols-3">
              <Input
                id="pz-label"
                label="field label"
                value={pz.label}
                onChange={(e) => {
                  set({ personalisation: { ...pz, label: e.target.value } });
                }}
              />
              <Input
                id="pz-max"
                label="max characters"
                inputMode="numeric"
                value={String(pz.maxLength)}
                onChange={(e) => {
                  set({
                    personalisation: {
                      ...pz,
                      maxLength: Number(e.target.value.replace(/\D/g, '')) || 1,
                    },
                  });
                }}
              />
              <fieldset className="m-0 border-0 p-0">
                <legend className="field-label p-0">fonts</legend>
                <div className="flex gap-3">
                  {PERSONALISATION_FONTS.map((f) => (
                    <Checkbox
                      key={f}
                      checked={pz.fonts.includes(f)}
                      onCheckedChange={(on) => {
                        const fonts = on ? [...pz.fonts, f] : pz.fonts.filter((x) => x !== f);
                        set({ personalisation: { ...pz, fonts } });
                      }}
                      label={f}
                    />
                  ))}
                </div>
              </fieldset>
            </div>
          ) : null}
        </section>

        <section
          aria-labelledby="bundle-title"
          className="flex flex-col gap-3 rounded-[18px] border border-line p-4"
        >
          <h2 id="bundle-title" className="m-0 text-[16px] font-medium">
            ready bundle
          </h2>
          <Checkbox
            checked={d.bundle !== null}
            onCheckedChange={(on) => {
              set({ bundle: on ? { occasions: '', inside: '' } : null });
            }}
            label="show this in the Gifting Studio’s ready bundles"
          />
          {d.bundle ? (
            <div className="grid gap-3 md:grid-cols-2">
              <Input
                id="bundle-occasions"
                label="occasions"
                hint="comma separated, e.g. birthday, bestie"
                value={d.bundle.occasions}
                error={errors['bundle.occasions']}
                onChange={(e) => {
                  if (d.bundle) set({ bundle: { ...d.bundle, occasions: e.target.value } });
                }}
              />
              <Input
                id="bundle-inside"
                label="what’s inside"
                hint="e.g. lip oil · mini perfume · scrunchies"
                value={d.bundle.inside}
                error={errors['bundle.inside']}
                onChange={(e) => {
                  if (d.bundle) set({ bundle: { ...d.bundle, inside: e.target.value } });
                }}
              />
            </div>
          ) : null}
        </section>

        <section
          aria-labelledby="seo-title"
          className="flex flex-col gap-3 rounded-[18px] border border-line p-4"
        >
          <h2 id="seo-title" className="m-0 text-[16px] font-medium">
            search & sharing
          </h2>
          <p className="muted m-0 text-[13px]">
            Optional. Empty uses the product name and description.
          </p>
          <Input
            id="seo-title-input"
            label="search title"
            hint="around 50–60 characters"
            value={d.seoTitle}
            error={errors.seoTitle}
            onChange={(e) => {
              set({ seoTitle: e.target.value });
            }}
          />
          <Textarea
            id="seo-description-input"
            label="search description"
            hint="around 150 characters"
            rows={3}
            value={d.seoDescription}
            error={errors.seoDescription}
            onChange={(e) => {
              set({ seoDescription: e.target.value });
            }}
          />
        </section>

        <section aria-labelledby="variants-title" className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h2 id="variants-title" className="m-0 text-[16px] font-medium">
              variants (option, SKU, price, MRP, stock)
            </h2>
            <Button
              type="button"
              variant="line"
              size="sm"
              onClick={() => {
                set({ variants: [...d.variants, emptyVariant()] });
              }}
            >
              add variant
            </Button>
          </div>
          {errors.variants ? <p className="field-error mt-0">{errors.variants}</p> : null}
          <Table label="Variants" head={['option', 'SKU', 'price', 'MRP', 'stock', 'swatch', '']}>
            {d.variants.map((v, i) => (
              <tr key={v.key}>
                <Td>
                  <Input
                    id={`v-name-${v.key}`}
                    label={`option ${i + 1}`}
                    hideLabel
                    value={v.name}
                    error={errors[`variants.${i}.name`]}
                    onChange={(e) => {
                      setVariant(v.key, { name: e.target.value });
                    }}
                  />
                </Td>
                <Td>
                  <Input
                    id={`v-sku-${v.key}`}
                    label={`SKU ${i + 1}`}
                    hideLabel
                    value={v.sku}
                    error={errors[`variants.${i}.sku`]}
                    onChange={(e) => {
                      setVariant(v.key, { sku: e.target.value.toUpperCase() });
                    }}
                  />
                </Td>
                <Td>
                  <RupeeInput
                    id={`v-price-${v.key}`}
                    label={`price ${i + 1}`}
                    hideLabel
                    hint=" "
                    value={v.price}
                    error={errors[`variants.${i}.price`]}
                    onChange={(p) => {
                      setVariant(v.key, { price: p });
                    }}
                  />
                </Td>
                <Td>
                  <RupeeInput
                    id={`v-mrp-${v.key}`}
                    label={`MRP ${i + 1}`}
                    hideLabel
                    hint=" "
                    value={v.mrp}
                    error={errors[`variants.${i}.mrp`]}
                    onChange={(p) => {
                      setVariant(v.key, { mrp: p });
                    }}
                  />
                </Td>
                <Td>
                  <Input
                    id={`v-stock-${v.key}`}
                    label={`stock ${i + 1}`}
                    hideLabel
                    inputMode="numeric"
                    value={v.stock}
                    error={errors[`variants.${i}.stock`]}
                    onChange={(e) => {
                      setVariant(v.key, { stock: e.target.value.replace(/\D/g, '') });
                    }}
                  />
                </Td>
                <Td>
                  <Input
                    id={`v-hex-${v.key}`}
                    label={`swatch colour ${i + 1}`}
                    hideLabel
                    placeholder="#F6C9C6"
                    value={v.swatchHex}
                    error={errors[`variants.${i}.swatchHex`]}
                    onChange={(e) => {
                      setVariant(v.key, { swatchHex: e.target.value });
                    }}
                  />
                </Td>
                <Td>
                  <Button
                    type="button"
                    variant="line"
                    size="sm"
                    disabled={d.variants.length === 1}
                    onClick={() => {
                      set({ variants: d.variants.filter((x) => x.key !== v.key) });
                    }}
                  >
                    remove<span className="sr-only"> option {i + 1}</span>
                  </Button>
                </Td>
              </tr>
            ))}
          </Table>
        </section>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="dark" disabled={busy}>
            {busy ? 'saving…' : initial ? 'save changes' : 'create product'}
          </Button>
          {initial ? (
            <Button
              type="button"
              variant="line"
              disabled={busy}
              onClick={() => {
                setRemoving(true);
              }}
            >
              remove
            </Button>
          ) : null}
          <span role="status" className="text-[14px] text-sage">
            {saved}
          </span>
        </div>
      </form>
      <RemoveProductDialog
        product={removing && initial ? { id: initial.id, name: d.name, status: d.status } : null}
        onClose={() => {
          setRemoving(false);
        }}
        onArchived={(product) => {
          setRemoving(false);
          setD(toDraft(product));
          setSaved('Archived: it’s no longer in the shop. Orders keep their history.');
        }}
        onDeleted={() => {
          toast(`Deleted “${d.name}”.`);
          router.replace('/admin/products');
        }}
      />
    </AdminPage>
  );
}

/** /admin/products/new and /admin/products/[id]. */
export function ProductEditor({ id }: { id: string | null }) {
  const product = useAdminData<{ product: AdminProduct }>(id ? `/admin/products/${id}` : null);
  const cats = useAdminData<{ categories: AdminCategory[] }>('/admin/categories');
  if (product.error || cats.error) return <ErrorNote message={product.error ?? cats.error} />;
  if (!cats.data || (id && !product.data)) return <Loading />;
  return (
    <Editor
      key={product.data?.product.id ?? 'new'}
      initial={product.data?.product ?? null}
      categories={cats.data.categories}
    />
  );
}
