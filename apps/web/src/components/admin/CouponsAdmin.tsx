'use client';

import { couponFormSchema, formatINR, type AdminCoupon } from '@bb/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Field';
import { Dialog } from '@/components/ui/Overlay';
import { Select } from '@/components/ui/Select';
import { api } from '@/lib/api';
import { apiErrors, zodErrors, type FieldErrors } from '@/lib/forms';
import {
  AdminPage,
  Empty,
  ErrorNote,
  Loading,
  RupeeInput,
  StatusPill,
  Table,
  Td,
  useAdminData,
} from './ui';

interface Draft {
  id: string | null;
  code: string;
  type: 'flat' | 'percent';
  flat: number | null;
  percent: string;
  maxDiscount: number | null;
  minOrder: number | null;
  maxUses: string;
  maxUsesPerCustomer: string;
  firstOrderOnly: boolean;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
}

const EMPTY: Draft = {
  id: null,
  code: '',
  type: 'flat',
  flat: null,
  percent: '10',
  maxDiscount: null,
  minOrder: 0,
  maxUses: '',
  maxUsesPerCustomer: '',
  firstOrderOnly: false,
  startsAt: '',
  endsAt: '',
  isActive: true,
};

/** <input type="datetime-local"> value in the admin's own time zone. */
const toLocal = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

export function describeCoupon(c: AdminCoupon): string {
  const off =
    c.type === 'flat'
      ? `${formatINR(c.value)} off`
      : `${c.value}% off${c.maxDiscount ? ` up to ${formatINR(c.maxDiscount)}` : ''}`;
  return [
    off,
    c.minOrder ? `orders from ${formatINR(c.minOrder)}` : null,
    c.firstOrderOnly ? 'first order only' : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** /admin/coupons: flat or percent, cap, minimum, uses, first order only, dates, active. */
export function CouponsAdmin() {
  const { data, setData, error } = useAdminData<{ coupons: AdminCoupon[] }>('/admin/coupons');
  const [d, setD] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = (fn: () => Promise<{ coupons: AdminCoupon[] }>, close = true) => {
    setBusy(true);
    setMessage(null);
    fn()
      .then((r) => {
        setData(r);
        if (close) setD(null);
      })
      .catch((err: unknown) => {
        const { fields, message: m } = apiErrors(err);
        setErrors(fields);
        setMessage(m);
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const save = () => {
    if (!d) return;
    const parsed = couponFormSchema.safeParse({
      code: d.code,
      type: d.type,
      value: d.type === 'flat' ? (d.flat ?? 0) : Number(d.percent) || 0,
      maxDiscount: d.type === 'percent' ? d.maxDiscount : null,
      minOrder: d.minOrder ?? 0,
      maxUses: d.maxUses ? Number(d.maxUses) : null,
      maxUsesPerCustomer: d.maxUsesPerCustomer ? Number(d.maxUsesPerCustomer) : null,
      firstOrderOnly: d.firstOrderOnly,
      startsAt: d.startsAt ? new Date(d.startsAt) : null,
      endsAt: d.endsAt ? new Date(d.endsAt) : null,
      isActive: d.isActive,
    });
    if (!parsed.success) {
      setErrors(zodErrors(parsed.error));
      return;
    }
    setErrors({});
    run(() =>
      d.id
        ? api.put<{ coupons: AdminCoupon[] }>(`/admin/coupons/${d.id}`, parsed.data)
        : api.post<{ coupons: AdminCoupon[] }>('/admin/coupons', parsed.data),
    );
  };

  return (
    <AdminPage
      title="coupons"
      actions={
        <Button
          variant="dark"
          size="sm"
          onClick={() => {
            setErrors({});
            setMessage(null);
            setD(EMPTY);
          }}
        >
          new coupon
        </Button>
      }
    >
      <ErrorNote message={error ?? (d ? null : message)} />
      {!data ? (
        <Loading />
      ) : data.coupons.length === 0 ? (
        <Empty>No coupons yet.</Empty>
      ) : (
        <Table label="Coupons" head={['code', 'offer', 'used', 'live', '']}>
          {data.coupons.map((c) => (
            <tr key={c.id}>
              <Td className="font-medium">{c.code}</Td>
              <Td>{describeCoupon(c)}</Td>
              <Td>
                {c.usedCount}
                {c.maxUses ? ` / ${c.maxUses}` : ''}
              </Td>
              <Td>
                <StatusPill tone={c.isActive ? 'good' : 'plain'}>
                  {c.isActive ? 'active' : 'off'}
                </StatusPill>
              </Td>
              <Td className="whitespace-nowrap">
                <Button
                  variant="line"
                  size="sm"
                  onClick={() => {
                    setErrors({});
                    setMessage(null);
                    setD({
                      id: c.id,
                      code: c.code,
                      type: c.type,
                      flat: c.type === 'flat' ? c.value : null,
                      percent: c.type === 'percent' ? String(c.value) : '10',
                      maxDiscount: c.maxDiscount,
                      minOrder: c.minOrder,
                      maxUses: c.maxUses ? String(c.maxUses) : '',
                      maxUsesPerCustomer: c.maxUsesPerCustomer ? String(c.maxUsesPerCustomer) : '',
                      firstOrderOnly: c.firstOrderOnly,
                      startsAt: toLocal(c.startsAt),
                      endsAt: toLocal(c.endsAt),
                      isActive: c.isActive,
                    });
                  }}
                >
                  edit<span className="sr-only"> {c.code}</span>
                </Button>{' '}
                <Button
                  variant="line"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    run(
                      () => api.delete<{ coupons: AdminCoupon[] }>(`/admin/coupons/${c.id}`),
                      false,
                    );
                  }}
                >
                  delete<span className="sr-only"> {c.code}</span>
                </Button>
              </Td>
            </tr>
          ))}
        </Table>
      )}
      <Dialog
        open={d !== null}
        onOpenChange={(o) => {
          if (!o) setD(null);
        }}
        title={d?.id ? 'edit coupon' : 'new coupon'}
        width={560}
      >
        {d ? (
          <form
            noValidate
            className="grid gap-3 md:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <div className="md:col-span-2">
              <ErrorNote message={message} />
            </div>
            <Input
              id="cp-code"
              label="code"
              value={d.code}
              error={errors.code}
              onChange={(e) => {
                setD({ ...d, code: e.target.value.toUpperCase() });
              }}
            />
            <Select
              label="type"
              value={d.type}
              onValueChange={(v) => {
                setD({ ...d, type: v });
              }}
              options={[
                { value: 'flat', label: 'flat amount off' },
                { value: 'percent', label: 'percent off' },
              ]}
            />
            {d.type === 'flat' ? (
              <RupeeInput
                id="cp-flat"
                label="amount off"
                value={d.flat}
                error={errors.value}
                onChange={(p) => {
                  setD({ ...d, flat: p });
                }}
              />
            ) : (
              <>
                <Input
                  id="cp-pct"
                  label="percent off"
                  inputMode="numeric"
                  value={d.percent}
                  error={errors.value}
                  onChange={(e) => {
                    setD({ ...d, percent: e.target.value.replace(/\D/g, '') });
                  }}
                />
                <RupeeInput
                  id="cp-cap"
                  label="at most"
                  allowEmpty
                  value={d.maxDiscount}
                  error={errors.maxDiscount}
                  onChange={(p) => {
                    setD({ ...d, maxDiscount: p });
                  }}
                />
              </>
            )}
            <RupeeInput
              id="cp-min"
              label="minimum order"
              value={d.minOrder}
              error={errors.minOrder}
              onChange={(p) => {
                setD({ ...d, minOrder: p });
              }}
            />
            <Input
              id="cp-uses"
              label="total uses (empty = no limit)"
              inputMode="numeric"
              value={d.maxUses}
              error={errors.maxUses}
              onChange={(e) => {
                setD({ ...d, maxUses: e.target.value.replace(/\D/g, '') });
              }}
            />
            <Input
              id="cp-per-customer"
              label="uses per shopper (empty = no limit)"
              hint="matched by account, email or mobile number"
              inputMode="numeric"
              value={d.maxUsesPerCustomer}
              error={errors.maxUsesPerCustomer}
              onChange={(e) => {
                setD({ ...d, maxUsesPerCustomer: e.target.value.replace(/\D/g, '') });
              }}
            />
            <Input
              id="cp-start"
              label="starts (optional)"
              type="datetime-local"
              value={d.startsAt}
              onChange={(e) => {
                setD({ ...d, startsAt: e.target.value });
              }}
            />
            <Input
              id="cp-end"
              label="ends (optional)"
              type="datetime-local"
              value={d.endsAt}
              error={errors.endsAt}
              onChange={(e) => {
                setD({ ...d, endsAt: e.target.value });
              }}
            />
            <Checkbox
              className="md:col-span-2"
              checked={d.firstOrderOnly}
              onCheckedChange={(v) => {
                setD({ ...d, firstOrderOnly: v });
              }}
              label="first order only"
            />
            <Checkbox
              className="md:col-span-2"
              checked={d.isActive}
              onCheckedChange={(v) => {
                setD({ ...d, isActive: v });
              }}
              label="active"
            />
            <Button type="submit" variant="dark" disabled={busy} className="md:col-span-2">
              {busy ? 'saving…' : 'save coupon'}
            </Button>
          </form>
        ) : null}
      </Dialog>
    </AdminPage>
  );
}
