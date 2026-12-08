'use client';

import {
  ADMIN_PRODUCT_SORT_LABELS,
  ADMIN_PRODUCT_SORTS,
  PRODUCT_ATTENTION,
  PRODUCT_ATTENTION_LABELS,
  PRODUCT_STATUSES,
  STOCK_FILTERS,
  formatINR,
  type AdminCategory,
  type AdminProductRow,
  type Paged,
} from '@bb/shared';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import Image from '@/components/ui/Image';
import { Button, buttonClass } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Field';
import { Select } from '@/components/ui/Select';
import { toast } from '@/components/ui/Toast';
import { can, useAdminSession } from '@/lib/admin-session';
import { BulkBar } from './products/BulkBar';
import { CsvTools } from './products/CsvTools';
import { QuickEdit } from './products/QuickEdit';
import { RemoveProductDialog, type RemovableProduct } from './RemoveProductDialog';
import {
  AdminPage,
  Empty,
  ErrorNote,
  Loading,
  Pager,
  paiseFromText,
  StatusPill,
  Table,
  Td,
  textFromPaise,
  useAdminData,
} from './ui';

const LIMIT = 25;
const ALL = 'all';

const STOCK_LABELS = { in: 'in stock', low: 'running low', out: 'sold out' } as const;

/** URL filters the products list understands (anything else in the URL is ignored). */
export const PRODUCT_LIST_PARAMS = [
  'q',
  'status',
  'attention',
  'categoryId',
  'tag',
  'stock',
  'completeness',
  'minPrice',
  'maxPrice',
  'sort',
] as const;

const oneOf = <T extends string>(list: readonly T[], v: string | null): T | '' =>
  (list as readonly string[]).includes(v ?? '') ? (v as T) : '';

/** The API query for the list, from the page's URL. */
export function productListQuery(params: URLSearchParams, limit = LIMIT): URLSearchParams {
  const page = Number(params.get('page') ?? '1') || 1;
  const out = new URLSearchParams({ page: String(page), limit: String(limit) });
  const keep: Record<string, string> = {
    q: params.get('q')?.trim() ?? '',
    status: oneOf(PRODUCT_STATUSES, params.get('status')),
    attention: oneOf(PRODUCT_ATTENTION, params.get('attention')),
    categoryId: params.get('categoryId') ?? '',
    tag: params.get('tag')?.trim().toLowerCase() ?? '',
    stock: oneOf(STOCK_FILTERS, params.get('stock')),
    completeness: oneOf(['complete', 'incomplete'] as const, params.get('completeness')),
    minPrice: /^\d+$/.test(params.get('minPrice') ?? '') ? (params.get('minPrice') ?? '') : '',
    maxPrice: /^\d+$/.test(params.get('maxPrice') ?? '') ? (params.get('maxPrice') ?? '') : '',
    sort: oneOf(ADMIN_PRODUCT_SORTS, params.get('sort')),
  };
  for (const [k, v] of Object.entries(keep)) if (v) out.set(k, v);
  return out;
}

const tone = (s: AdminProductRow['status']) =>
  s === 'active' ? 'good' : s === 'archived' ? 'bad' : 'plain';

/**
 * /admin/products: search and filters (status, needs attention, category with its
 * sub-categories, tag, price, stock, completeness), sorting, a table on wide screens and cards on
 * phones, quick edit, bulk changes with a preview, and the prices-and-stock CSV.
 */
export function ProductsAdmin() {
  const router = useRouter();
  const params = useSearchParams();
  const admin = useAdminSession((s) => s.admin);
  const canRemove = can(admin, 'products.archive');
  const query = productListQuery(params);
  const page = Number(query.get('page'));
  const get = (k: string) => query.get(k) ?? '';
  const [q, setQ] = useState(get('q'));
  const [tag, setTag] = useState(get('tag'));
  const [minPrice, setMinPrice] = useState(
    textFromPaise(get('minPrice') ? Number(get('minPrice')) : null),
  );
  const [maxPrice, setMaxPrice] = useState(
    textFromPaise(get('maxPrice') ? Number(get('maxPrice')) : null),
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [removing, setRemoving] = useState<RemovableProduct | null>(null);
  const [quick, setQuick] = useState<string | null>(null);
  const { data, error, reload } = useAdminData<Paged<AdminProductRow>>(
    `/admin/products?${query.toString()}`,
  );
  const cats = useAdminData<{ categories: AdminCategory[] }>('/admin/categories');
  const categories = cats.data?.categories ?? [];

  const go = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!('page' in patch)) next.delete('page');
    router.replace(`/admin/products?${next.toString()}`);
  };

  const pageIds = data?.items.map((p) => p.id) ?? [];
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => selected.includes(id));
  const toggle = (id: string, on: boolean) => {
    setSelected(on ? [...selected, id] : selected.filter((x) => x !== id));
  };
  const filtered = PRODUCT_LIST_PARAMS.some((k) => k !== 'sort' && get(k));

  const select = (label: string, key: string, options: { value: string; label: string }[]) => (
    <Select
      label={label}
      value={get(key) || ALL}
      triggerClassName="min-w-0 w-full"
      onValueChange={(v) => {
        go({ [key]: v === ALL ? '' : v });
      }}
      options={options}
    />
  );

  const rowActions = (p: AdminProductRow): ReactNode => (
    <div className="flex flex-wrap gap-2">
      <Link
        href={`/admin/products/${p.id}`}
        className={buttonClass({ variant: 'line', size: 'sm' })}
      >
        edit<span className="sr-only"> {p.name}</span>
      </Link>
      <Button
        variant="line"
        size="sm"
        onClick={() => {
          setQuick(p.id);
        }}
      >
        quick edit<span className="sr-only"> {p.name}</span>
      </Button>
      {canRemove ? (
        <Button
          variant="line"
          size="sm"
          onClick={() => {
            setRemoving({ id: p.id, name: p.name, status: p.status });
          }}
        >
          remove<span className="sr-only"> {p.name}</span>
        </Button>
      ) : null}
    </div>
  );

  const stockText = (p: AdminProductRow) => (
    <>
      <span className={p.lowStock ? 'font-semibold text-rose' : ''}>{p.stock}</span>
      {p.lowStock ? <span className="sr-only"> (low)</span> : null}
    </>
  );

  return (
    <AdminPage
      title="products"
      actions={
        <>
          <CsvTools onImported={reload} />
          <Link href="/admin/products/new" className={buttonClass({ variant: 'dark', size: 'sm' })}>
            new product
          </Link>
        </>
      }
    >
      <div className="grid gap-3 md:grid-cols-2 md:items-end xl:grid-cols-4">
        <form
          role="search"
          className="md:col-span-2"
          onSubmit={(e) => {
            e.preventDefault();
            go({ q: q.trim() });
          }}
        >
          <Input
            id="products-q"
            label="search"
            placeholder="name, slug or SKU"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
            }}
          />
        </form>
        {select('status', 'status', [
          { value: ALL, label: 'all' },
          ...PRODUCT_STATUSES.map((s) => ({ value: s, label: s })),
        ])}
        {select('sort by', 'sort', [
          { value: ALL, label: ADMIN_PRODUCT_SORT_LABELS.name },
          ...ADMIN_PRODUCT_SORTS.filter((s) => s !== 'name').map((s) => ({
            value: s,
            label: ADMIN_PRODUCT_SORT_LABELS[s],
          })),
        ])}
        {select('category', 'categoryId', [
          { value: ALL, label: 'all categories' },
          ...categories.map((c) => ({
            value: c.id,
            label: c.parentId ? `— ${c.name}` : c.name,
          })),
        ])}
        {select('stock', 'stock', [
          { value: ALL, label: 'any stock' },
          ...STOCK_FILTERS.map((s) => ({ value: s, label: STOCK_LABELS[s] })),
        ])}
        {select('completeness', 'completeness', [
          { value: ALL, label: 'any' },
          { value: 'incomplete', label: 'missing something' },
          { value: 'complete', label: 'complete' },
        ])}
        {select('needs attention', 'attention', [
          { value: ALL, label: 'any product' },
          ...PRODUCT_ATTENTION.map((a) => ({ value: a, label: PRODUCT_ATTENTION_LABELS[a] })),
        ])}
      </div>
      <form
        aria-label="Tag and price"
        className="grid gap-3 sm:grid-cols-2 sm:items-end xl:grid-cols-[1fr_1fr_1fr_auto_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          const lo = paiseFromText(minPrice);
          const hi = paiseFromText(maxPrice);
          go({
            tag: tag.trim().toLowerCase(),
            minPrice: lo === null ? '' : String(lo),
            maxPrice: hi === null ? '' : String(hi),
          });
        }}
      >
        <Input
          id="products-tag"
          label="tag"
          value={tag}
          onChange={(e) => {
            setTag(e.target.value);
          }}
        />
        <Input
          id="products-min"
          label="from (₹)"
          inputMode="decimal"
          value={minPrice}
          onChange={(e) => {
            setMinPrice(e.target.value);
          }}
        />
        <Input
          id="products-max"
          label="up to (₹)"
          inputMode="decimal"
          value={maxPrice}
          onChange={(e) => {
            setMaxPrice(e.target.value);
          }}
        />
        <Button type="submit" variant="line">
          apply
        </Button>
        {filtered ? (
          <Button
            variant="line"
            onClick={() => {
              setQ('');
              setTag('');
              setMinPrice('');
              setMaxPrice('');
              router.replace(
                get('sort') ? `/admin/products?sort=${get('sort')}` : '/admin/products',
              );
            }}
          >
            clear filters
          </Button>
        ) : null}
      </form>
      <ErrorNote message={error} />
      {!data ? (
        <Loading />
      ) : data.items.length === 0 ? (
        <Empty>No products match.</Empty>
      ) : (
        <>
          <p className="m-0 text-[13px] text-cocoa-700" aria-live="polite">
            {data.total} {data.total === 1 ? 'product' : 'products'}
          </p>
          <div className="hidden md:block">
            <Table
              label="Products"
              head={[
                <Checkbox
                  key="all"
                  checked={allOnPage}
                  onCheckedChange={(on) => {
                    setSelected(
                      on
                        ? [...new Set([...selected, ...pageIds])]
                        : selected.filter((id) => !pageIds.includes(id)),
                    );
                  }}
                  label={<span className="sr-only">select every product on this page</span>}
                />,
                'product',
                'category',
                'status',
                'from',
                'stock',
                'complete',
                'actions',
              ]}
            >
              {data.items.map((p) => (
                <tr key={p.id}>
                  <Td>
                    <Checkbox
                      checked={selected.includes(p.id)}
                      onCheckedChange={(on) => {
                        toggle(p.id, on);
                      }}
                      label={<span className="sr-only">select {p.name}</span>}
                    />
                  </Td>
                  <Td>
                    <Link href={`/admin/products/${p.id}`} className="font-medium underline">
                      {p.name}
                    </Link>
                    <span className="block text-[12px] text-cocoa-700">
                      {p.variantCount} {p.variantCount === 1 ? 'variant' : 'variants'}
                    </span>
                  </Td>
                  <Td>{p.categoryName}</Td>
                  <Td>
                    <StatusPill tone={tone(p.status)}>{p.status}</StatusPill>
                  </Td>
                  <Td className="price">{formatINR(p.minPrice)}</Td>
                  <Td>{stockText(p)}</Td>
                  <Td>{p.completeness}%</Td>
                  <Td className="whitespace-nowrap">{rowActions(p)}</Td>
                </tr>
              ))}
            </Table>
          </div>
          <ul aria-label="Products" className="m-0 flex list-none flex-col gap-3 p-0 md:hidden">
            {data.items.map((p) => (
              <li key={p.id} className="flex flex-col gap-3 rounded-[18px] border border-line p-3">
                <div className="flex gap-3">
                  <div className="ph w-16 shrink-0 overflow-hidden rounded-[12px_12px_4px_4px]">
                    {p.image ? (
                      <Image
                        src={p.image}
                        alt=""
                        width={64}
                        height={80}
                        className="size-full object-cover"
                      />
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <Link href={`/admin/products/${p.id}`} className="font-medium underline">
                      {p.name}
                    </Link>
                    <p className="m-0 text-[12px] text-cocoa-700">
                      {p.categoryName} · {formatINR(p.minPrice)} · stock {stockText(p)} ·{' '}
                      {p.completeness}% complete
                    </p>
                    <StatusPill tone={tone(p.status)}>{p.status}</StatusPill>
                  </div>
                  <Checkbox
                    checked={selected.includes(p.id)}
                    onCheckedChange={(on) => {
                      toggle(p.id, on);
                    }}
                    label={<span className="sr-only">select {p.name}</span>}
                  />
                </div>
                {rowActions(p)}
              </li>
            ))}
          </ul>
          <Pager
            page={page}
            limit={LIMIT}
            total={data.total}
            onPage={(n) => {
              go({ page: String(n) });
            }}
          />
        </>
      )}
      {selected.length ? (
        <BulkBar
          ids={selected}
          onClear={() => {
            setSelected([]);
          }}
          onDone={() => {
            setSelected([]);
            reload();
          }}
        />
      ) : null}
      <QuickEdit
        productId={quick}
        onClose={() => {
          setQuick(null);
        }}
        onSaved={() => {
          setQuick(null);
          reload();
        }}
      />
      <RemoveProductDialog
        product={removing}
        onClose={() => {
          setRemoving(null);
        }}
        onArchived={(archived) => {
          setRemoving(null);
          toast(`Archived “${archived.name}”: it’s no longer in the shop.`);
          reload();
        }}
        onDeleted={() => {
          toast(`Deleted “${removing?.name ?? 'product'}”.`);
          setRemoving(null);
          reload();
        }}
      />
    </AdminPage>
  );
}
