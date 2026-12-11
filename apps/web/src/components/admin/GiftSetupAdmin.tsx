'use client';

import { formatINR, giftBoxFormSchema, giftWrapFormSchema } from '@bb/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Field';
import { Dialog } from '@/components/ui/Overlay';
import { api } from '@/lib/api';
import { apiErrors, zodErrors, type FieldErrors } from '@/lib/forms';
import { MediaField } from './MediaField';
import {
  AdminPage,
  ErrorNote,
  Loading,
  RupeeInput,
  StatusPill,
  Table,
  Td,
  useAdminData,
} from './ui';

interface Box {
  id: string;
  name: string;
  capacity: number;
  price: number;
  image: string | null;
  sort: number;
  isActive: boolean;
}
interface Wrap {
  id: string;
  name: string;
  hex: string;
  price: number;
  isActive: boolean;
}
interface Setup {
  boxes: Box[];
  wraps: Wrap[];
}

type Editing =
  | {
      kind: 'box';
      id: string | null;
      name: string;
      capacity: string;
      price: number | null;
      image: string | null;
      sort: string;
      isActive: boolean;
    }
  | {
      kind: 'wrap';
      id: string | null;
      name: string;
      hex: string;
      price: number | null;
      isActive: boolean;
    };

/** /admin/gift-boxes: box sizes (name, capacity, price, image) and ribbon colours. */
export function GiftSetupAdmin() {
  const { data, setData, error } = useAdminData<Setup>('/admin/gift-boxes');
  const [edit, setEdit] = useState<Editing | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = () => {
    if (!edit) return;
    const parsed =
      edit.kind === 'box'
        ? giftBoxFormSchema.safeParse({
            name: edit.name,
            capacity: Number(edit.capacity),
            price: edit.price ?? -1,
            image: edit.image,
            sort: Number(edit.sort) || 0,
            isActive: edit.isActive,
          })
        : giftWrapFormSchema.safeParse({
            name: edit.name,
            hex: edit.hex,
            price: edit.price ?? 0,
            isActive: edit.isActive,
          });
    if (!parsed.success) {
      setErrors(zodErrors(parsed.error));
      return;
    }
    setErrors({});
    setBusy(true);
    setMessage(null);
    const base = edit.kind === 'box' ? '/admin/gift-boxes' : '/admin/gift-wraps';
    (edit.id
      ? api.put<Setup>(`${base}/${edit.id}`, parsed.data)
      : api.post<Setup>(base, parsed.data)
    )
      .then((d) => {
        setData(d);
        setEdit(null);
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

  return (
    <AdminPage
      title="gift box setup"
      intro="Box sizes and ribbons for the Gifting Studio. The 8% / 12% box savings live in sign-in & checkout settings."
    >
      <ErrorNote message={error} />
      {!data ? (
        <Loading />
      ) : (
        <>
          <section aria-labelledby="boxes-title" className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 id="boxes-title" className="m-0 text-[18px] font-normal">
                box sizes
              </h2>
              <Button
                variant="dark"
                size="sm"
                onClick={() => {
                  setErrors({});
                  setEdit({
                    kind: 'box',
                    id: null,
                    name: '',
                    capacity: '3',
                    price: null,
                    image: null,
                    sort: String(data.boxes.length),
                    isActive: true,
                  });
                }}
              >
                new box
              </Button>
            </div>
            <Table label="Box sizes" head={['box', 'holds', 'price', 'offered', '']}>
              {data.boxes.map((b) => (
                <tr key={b.id}>
                  <Td>{b.name}</Td>
                  <Td>{b.capacity} items</Td>
                  <Td className="price">{formatINR(b.price)}</Td>
                  <Td>
                    <StatusPill tone={b.isActive ? 'good' : 'plain'}>
                      {b.isActive ? 'offered' : 'off'}
                    </StatusPill>
                  </Td>
                  <Td>
                    <Button
                      variant="line"
                      size="sm"
                      onClick={() => {
                        setErrors({});
                        setEdit({
                          kind: 'box',
                          ...b,
                          capacity: String(b.capacity),
                          sort: String(b.sort),
                        });
                      }}
                    >
                      edit<span className="sr-only"> {b.name}</span>
                    </Button>
                  </Td>
                </tr>
              ))}
            </Table>
          </section>
          <section aria-labelledby="wraps-title" className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 id="wraps-title" className="m-0 text-[18px] font-normal">
                ribbons
              </h2>
              <Button
                variant="dark"
                size="sm"
                onClick={() => {
                  setErrors({});
                  setEdit({
                    kind: 'wrap',
                    id: null,
                    name: '',
                    hex: '#F6C9C6',
                    price: 0,
                    isActive: true,
                  });
                }}
              >
                new ribbon
              </Button>
            </div>
            <Table label="Ribbons" head={['ribbon', 'colour', 'price', 'offered', '']}>
              {data.wraps.map((w) => (
                <tr key={w.id}>
                  <Td>{w.name}</Td>
                  <Td>
                    <span className="inline-flex items-center gap-2">
                      <span
                        aria-hidden
                        className="size-5 rounded-full ring-1 ring-line"
                        style={{ background: w.hex }}
                      />
                      {w.hex}
                    </span>
                  </Td>
                  <Td className="price">{w.price ? formatINR(w.price) : 'free'}</Td>
                  <Td>
                    <StatusPill tone={w.isActive ? 'good' : 'plain'}>
                      {w.isActive ? 'offered' : 'off'}
                    </StatusPill>
                  </Td>
                  <Td>
                    <Button
                      variant="line"
                      size="sm"
                      onClick={() => {
                        setErrors({});
                        setEdit({ kind: 'wrap', ...w });
                      }}
                    >
                      edit<span className="sr-only"> {w.name}</span>
                    </Button>
                  </Td>
                </tr>
              ))}
            </Table>
          </section>
        </>
      )}
      <Dialog
        open={edit !== null}
        onOpenChange={(o) => {
          if (!o) setEdit(null);
        }}
        title={edit ? `${edit.id ? 'edit' : 'new'} ${edit.kind === 'box' ? 'box' : 'ribbon'}` : ''}
      >
        {edit ? (
          <form
            noValidate
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <ErrorNote message={message} />
            <Input
              id="g-name"
              label="name"
              value={edit.name}
              error={errors.name}
              onChange={(e) => {
                setEdit({ ...edit, name: e.target.value });
              }}
            />
            {edit.kind === 'box' ? (
              <>
                <Input
                  id="g-cap"
                  label="holds (items)"
                  inputMode="numeric"
                  value={edit.capacity}
                  error={errors.capacity}
                  onChange={(e) => {
                    setEdit({ ...edit, capacity: e.target.value.replace(/\D/g, '') });
                  }}
                />
                <RupeeInput
                  id="g-price"
                  label="price"
                  value={edit.price}
                  error={errors.price}
                  onChange={(p) => {
                    setEdit({ ...edit, price: p });
                  }}
                />
                <Input
                  id="g-sort"
                  label="order"
                  inputMode="numeric"
                  value={edit.sort}
                  onChange={(e) => {
                    setEdit({ ...edit, sort: e.target.value.replace(/\D/g, '') });
                  }}
                />
                <MediaField
                  label="box photo"
                  folder="gift-boxes"
                  max={1}
                  value={edit.image ? [edit.image] : []}
                  onChange={(u) => {
                    setEdit({ ...edit, image: u[0] ?? null });
                  }}
                />
              </>
            ) : (
              <>
                <Input
                  id="g-hex"
                  label="colour (hex)"
                  value={edit.hex}
                  error={errors.hex}
                  onChange={(e) => {
                    setEdit({ ...edit, hex: e.target.value });
                  }}
                />
                <RupeeInput
                  id="g-wprice"
                  label="price (0 = free)"
                  value={edit.price}
                  error={errors.price}
                  onChange={(p) => {
                    setEdit({ ...edit, price: p });
                  }}
                />
              </>
            )}
            <Checkbox
              checked={edit.isActive}
              onCheckedChange={(v) => {
                setEdit({ ...edit, isActive: v });
              }}
              label="offer it in the Gifting Studio"
            />
            <Button type="submit" variant="dark" disabled={busy}>
              {busy ? 'saving…' : 'save'}
            </Button>
          </form>
        ) : null}
      </Dialog>
    </AdminPage>
  );
}
