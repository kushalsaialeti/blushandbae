'use client';

import { PRODUCT_STATUSES, formatINR, type AdminProductRow, type Paged } from '@bb/shared';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button, buttonClass } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { Select } from '@/components/ui/Select';
import { toast } from '@/components/ui/Toast';
import { RemoveProductDialog, type RemovableProduct } from './RemoveProductDialog';
import {
  AdminPage,
  Empty,
  ErrorNote,
  Loading,
  Pager,
  StatusPill,
  Table,
  Td,
  useAdminData,
} from './ui';

const LIMIT = 25;

/** /admin/products: search, filter by status, stock column, edit and remove per row. */
export function ProductsAdmin() {
  const router = useRouter();
  const params = useSearchParams();
  const status = params.get('status') ?? '';
  const page = Number(params.get('page') ?? '1') || 1;
  const [q, setQ] = useState(params.get('q') ?? '');
  const query = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
  if (status) query.set('status', status);
  if (params.get('q')) query.set('q', params.get('q') ?? '');
  const [removing, setRemoving] = useState<RemovableProduct | null>(null);
  const { data, error, reload } = useAdminData<Paged<AdminProductRow>>(
    `/admin/products?${query.toString()}`,
  );

  const go = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!('page' in patch)) next.delete('page');
    router.replace(`/admin/products?${next.toString()}`);
  };

  return (
    <AdminPage
      title="products"
      actions={
        <Link href="/admin/products/new" className={buttonClass({ variant: 'dark', size: 'sm' })}>
          new product
        </Link>
      }
    >
      <div className="grid gap-3 md:grid-cols-[2fr_1fr] md:items-end">
        <form
          role="search"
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
        <Select
          label="status"
          value={status || 'all'}
          onValueChange={(v) => {
            go({ status: v === 'all' ? '' : v });
          }}
          options={[
            { value: 'all', label: 'all' },
            ...PRODUCT_STATUSES.map((s) => ({ value: s, label: s })),
          ]}
        />
      </div>
      <ErrorNote message={error} />
      {!data ? (
        <Loading />
      ) : data.items.length === 0 ? (
        <Empty>No products match.</Empty>
      ) : (
        <>
          <Table
            label="Products"
            head={['product', 'category', 'status', 'from', 'stock', 'actions']}
          >
            {data.items.map((p) => (
              <tr key={p.id}>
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
                  <StatusPill
                    tone={
                      p.status === 'active' ? 'good' : p.status === 'archived' ? 'bad' : 'plain'
                    }
                  >
                    {p.status}
                  </StatusPill>
                </Td>
                <Td className="price">{formatINR(p.minPrice)}</Td>
                <Td>
                  <span className={p.lowStock ? 'font-semibold text-rose' : ''}>{p.stock}</span>
                  {p.lowStock ? <span className="sr-only"> (low)</span> : null}
                </Td>
                <Td className="whitespace-nowrap">
                  <div className="flex gap-2">
                    <Link
                      href={`/admin/products/${p.id}`}
                      className={buttonClass({ variant: 'line', size: 'sm' })}
                    >
                      edit<span className="sr-only"> {p.name}</span>
                    </Link>
                    <Button
                      type="button"
                      variant="line"
                      size="sm"
                      onClick={() => {
                        setRemoving({ id: p.id, name: p.name, status: p.status });
                      }}
                    >
                      remove<span className="sr-only"> {p.name}</span>
                    </Button>
                  </div>
                </Td>
              </tr>
            ))}
          </Table>
          <Pager
            page={page}
            limit={LIMIT}
            total={data.total}
            onPage={(p) => {
              go({ page: String(p) });
            }}
          />
        </>
      )}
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
