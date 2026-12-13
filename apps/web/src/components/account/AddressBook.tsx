'use client';

import { addressSchema, type SavedAddress } from '@bb/shared';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Field';
import { Dialog } from '@/components/ui/Overlay';
import { Skeleton } from '@/components/ui/Skeleton';
import { api, ClientApiError } from '@/lib/api';
import { apiErrors, focusFirstError, zodErrors, type FieldErrors } from '@/lib/forms';

interface Draft {
  name: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
}

const EMPTY: Draft = {
  name: '',
  phone: '',
  line1: '',
  line2: '',
  city: '',
  state: '',
  pincode: '',
  isDefault: false,
};

const IDS: Record<string, string> = {
  name: 'addr-name',
  phone: 'addr-phone',
  pincode: 'addr-pincode',
  line1: 'addr-line1',
  line2: 'addr-line2',
  city: 'addr-city',
  state: 'addr-state',
};

export function addressLine(
  a: Pick<SavedAddress, 'line1' | 'line2' | 'city' | 'state' | 'pincode'>,
) {
  return [a.line1, a.line2, `${a.city}, ${a.state} ${a.pincode}`].filter(Boolean).join(', ');
}

/** /account/addresses: add, edit, delete, set default (section 3). */
export function AddressBook() {
  const [list, setList] = useState<SavedAddress[] | null>(null);
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get<{ addresses: SavedAddress[] }>('/me/addresses')
      .then((r) => {
        setList(r.addresses);
      })
      .catch((err: unknown) => {
        setMessage(err instanceof ClientApiError ? err.message : 'Couldn’t load your addresses.');
        setList([]);
      });
  }, []);

  const run = async (fn: () => Promise<{ addresses: SavedAddress[] }>) => {
    setBusy(true);
    setMessage(null);
    try {
      setList((await fn()).addresses);
      return true;
    } catch (err: unknown) {
      const { fields, message: m } = apiErrors(err);
      setErrors(fields);
      setMessage(m);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!editing) return;
    const d = editing.draft;
    const parsed = addressSchema.safeParse({ ...d, line2: d.line2.trim() || undefined });
    if (!parsed.success) {
      const e = zodErrors(parsed.error);
      setErrors(e);
      focusFirstError(e, IDS);
      return;
    }
    setErrors({});
    const ok = await run(() =>
      editing.id
        ? api.put<{ addresses: SavedAddress[] }>(`/me/addresses/${editing.id}`, parsed.data)
        : api.post<{ addresses: SavedAddress[] }>('/me/addresses', parsed.data),
    );
    if (ok) setEditing(null);
  };

  const field = (k: keyof Omit<Draft, 'isDefault'>) => ({
    id: IDS[k],
    value: editing?.draft[k] ?? '',
    error: errors[k],
    onChange: (e: { target: { value: string } }) => {
      setEditing((s) => (s ? { ...s, draft: { ...s.draft, [k]: e.target.value } } : s));
    },
  });

  return (
    <section aria-labelledby="addresses-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="addresses-title" className="m-0 text-[22px] font-normal">
          saved addresses
        </h2>
        <Button
          variant="dark"
          size="sm"
          onClick={() => {
            setErrors({});
            setEditing({ id: null, draft: { ...EMPTY, isDefault: (list?.length ?? 0) === 0 } });
          }}
        >
          add an address
        </Button>
      </div>
      {message && !editing ? (
        <p role="alert" className="m-0 mt-3 text-[14px] text-rose">
          {message}
        </p>
      ) : null}
      {!list ? (
        <Skeleton className="mt-4 h-28 w-full rounded-[20px]" />
      ) : list.length === 0 ? (
        <p className="muted mt-4">No saved addresses yet. Add one to check out faster.</p>
      ) : (
        <ul className="m-0 mt-4 grid grid-cols-[minmax(0,1fr)] list-none gap-3 p-0 md:grid-cols-2">
          {list.map((a) => (
            <li
              key={a.id}
              className="flex flex-col gap-2 rounded-[20px] border border-line bg-paper p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <b className="font-medium">{a.name}</b>
                {a.isDefault ? <span className="badge bg-blush">default</span> : null}
              </div>
              <p className="m-0 text-[14px] leading-[1.6] text-cocoa-700">
                {addressLine(a)}
                <br />
                {a.phone}
              </p>
              <div className="mt-auto flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
                <button
                  type="button"
                  className="min-h-6 border-0 bg-transparent p-0 underline"
                  onClick={() => {
                    setErrors({});
                    setEditing({
                      id: a.id,
                      draft: { ...a, line2: a.line2 ?? '' },
                    });
                  }}
                >
                  edit<span className="sr-only"> address for {a.name}</span>
                </button>
                {!a.isDefault ? (
                  <button
                    type="button"
                    className="min-h-6 border-0 bg-transparent p-0 underline"
                    disabled={busy}
                    onClick={() => {
                      void run(() =>
                        api.put<{ addresses: SavedAddress[] }>(`/me/addresses/${a.id}`, {
                          ...a,
                          line2: a.line2 ?? undefined,
                          isDefault: true,
                        }),
                      );
                    }}
                  >
                    make default
                  </button>
                ) : null}
                <button
                  type="button"
                  className="tap-44 min-h-6 border-0 bg-transparent p-0 text-rose underline"
                  disabled={busy}
                  onClick={() => {
                    void run(() =>
                      api.delete<{ addresses: SavedAddress[] }>(`/me/addresses/${a.id}`),
                    );
                  }}
                >
                  delete<span className="sr-only"> address for {a.name}</span>
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={editing !== null}
        onOpenChange={(o) => {
          if (!o) setEditing(null);
        }}
        title={editing?.id ? 'edit address' : 'add an address'}
        width={560}
      >
        <form
          noValidate
          className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          {message ? (
            <p role="alert" className="m-0 text-[14px] text-rose md:col-span-2">
              {message}
            </p>
          ) : null}
          <Input label="full name" autoComplete="name" {...field('name')} />
          <Input
            label="mobile number"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            {...field('phone')}
          />
          <Input
            label="pincode"
            inputMode="numeric"
            maxLength={6}
            autoComplete="postal-code"
            {...field('pincode')}
          />
          <span aria-hidden className="hidden md:block" />
          <Input
            label="house, street, area"
            autoComplete="address-line1"
            wrapperClassName="md:col-span-2"
            {...field('line1')}
          />
          <Input
            label="landmark (optional)"
            autoComplete="address-line2"
            wrapperClassName="md:col-span-2"
            {...field('line2')}
          />
          <Input label="city" autoComplete="address-level2" {...field('city')} />
          <Input label="state" autoComplete="address-level1" {...field('state')} />
          <Checkbox
            className="md:col-span-2"
            checked={editing?.draft.isDefault ?? false}
            onCheckedChange={(v) => {
              setEditing((s) => (s ? { ...s, draft: { ...s.draft, isDefault: v } } : s));
            }}
            label="use as my default address"
          />
          <Button type="submit" variant="dark" disabled={busy} className="md:col-span-2">
            {busy ? 'saving…' : 'save address'}
          </Button>
        </form>
      </Dialog>
    </section>
  );
}
