'use client';

import {
  PRODUCT_STATUSES,
  productQuickEditSchema,
  productStatusPermissions,
  type AdminProduct,
  type Paise,
  type ProductStatus,
} from '@bb/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { Dialog } from '@/components/ui/Overlay';
import { Select } from '@/components/ui/Select';
import { toast } from '@/components/ui/Toast';
import { api } from '@/lib/api';
import { can, useAdminSession } from '@/lib/admin-session';
import { apiErrors, zodErrors, type FieldErrors } from '@/lib/forms';
import { quickEditErrorItems } from '@/lib/product-errors';
import { ErrorNote, ErrorSummary, Loading, RupeeInput, useAdminData } from '../ui';

interface Row {
  id: string;
  name: string;
  sku: string;
  isActive: boolean;
  price: Paise | null;
  mrp: Paise | null;
  stock: string;
}

function Form({ product, onSaved }: { product: AdminProduct; onSaved: () => void }) {
  const admin = useAdminSession((s) => s.admin);
  const [status, setStatus] = useState<ProductStatus>(product.status);
  const [rows, setRows] = useState<Row[]>(() =>
    product.variants.map((v) => ({ ...v, stock: String(v.stock) })),
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Counts failed saves, so the error list is focused each time. */
  const [attempt, setAttempt] = useState(0);
  const fail = (fields: FieldErrors, msg: string | null) => {
    setErrors(fields);
    setMessage(
      msg ?? (Object.keys(fields).length > 0 ? null : 'We couldn’t save it. Please try again.'),
    );
    setAttempt((a) => a + 1);
  };
  const allowed = (to: ProductStatus) =>
    productStatusPermissions(product.status, to).every((p) => can(admin, p));
  const set = (id: string, patch: Partial<Row>) => {
    setRows(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const save = () => {
    const parsed = productQuickEditSchema.safeParse({
      ...(status === product.status ? {} : { status }),
      variants: rows.map((r) => ({
        id: r.id,
        price: r.price ?? 0,
        mrp: r.mrp ?? r.price ?? 0,
        stock: Number(r.stock) || 0,
      })),
    });
    if (!parsed.success) {
      fail(zodErrors(parsed.error), null);
      return;
    }
    setErrors({});
    setMessage(null);
    setBusy(true);
    api
      .patch<{ product: AdminProduct }>(`/admin/products/${product.id}/quick`, parsed.data)
      .then(() => {
        toast(`Saved “${product.name}”.`);
        onSaved();
      })
      .catch((err: unknown) => {
        const { fields, message: m } = apiErrors(err);
        fail(fields, m);
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <ErrorSummary items={quickEditErrorItems(errors, rows)} message={message} attempt={attempt} />
      <div id="q-status">
        <Select
          label="status"
          value={status}
          options={PRODUCT_STATUSES.map((s) => {
            const ok = s === product.status || allowed(s);
            return { value: s, label: ok ? s : `${s} (ask the owner)`, disabled: !ok };
          })}
          onValueChange={setStatus}
        />
      </div>
      {rows.map((r, i) => (
        <fieldset
          key={r.id}
          className="m-0 grid gap-2 rounded-[14px] border border-line p-3 sm:grid-cols-3"
        >
          <legend className="px-1 text-[13px] font-medium">
            {r.name} · {r.sku}
            {r.isActive ? '' : ' (switched off)'}
          </legend>
          <RupeeInput
            id={`q-price-${r.id}`}
            label="price"
            value={r.price}
            error={errors[`variants.${String(i)}.price`]}
            onChange={(p) => {
              set(r.id, { price: p });
            }}
          />
          <RupeeInput
            id={`q-mrp-${r.id}`}
            label="MRP"
            value={r.mrp}
            error={errors[`variants.${String(i)}.mrp`]}
            onChange={(p) => {
              set(r.id, { mrp: p });
            }}
          />
          <Input
            id={`q-stock-${r.id}`}
            label="stock"
            inputMode="numeric"
            value={r.stock}
            error={errors[`variants.${String(i)}.stock`]}
            onChange={(e) => {
              set(r.id, { stock: e.target.value.replace(/\D/g, '') });
            }}
          />
        </fieldset>
      ))}
      <Button type="submit" variant="dark" disabled={busy}>
        {busy ? 'saving…' : 'save'}
      </Button>
    </form>
  );
}

/** Status, prices and stock of one product, without leaving the list. */
export function QuickEdit({
  productId,
  onClose,
  onSaved,
}: {
  productId: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { data, error } = useAdminData<{ product: AdminProduct }>(
    productId ? `/admin/products/${productId}` : null,
  );
  const product = data?.product.id === productId ? data.product : undefined;
  return (
    <Dialog
      open={productId !== null}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={product ? `quick edit: ${product.name}` : 'quick edit'}
      width={640}
    >
      <ErrorNote message={error} />
      {product ? (
        <Form key={product.id} product={product} onSaved={onSaved} />
      ) : error ? null : (
        <Loading />
      )}
    </Dialog>
  );
}
