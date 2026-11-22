'use client';

import {
  collectionFormSchema,
  type AdminCollection,
  type AdminProductRow,
  type Paged,
} from '@bb/shared';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input, Textarea } from '@/components/ui/Field';
import { Dialog } from '@/components/ui/Overlay';
import { api } from '@/lib/api';
import { apiErrors, zodErrors, type FieldErrors } from '@/lib/forms';
import { MediaField } from './MediaField';
import { AdminPage, ErrorNote, Loading, StatusPill, Table, Td, useAdminData } from './ui';

interface Draft {
  id: string | null;
  title: string;
  slug: string;
  story: string;
  heroImage: string | null;
  sort: string;
  isVisible: boolean;
  productIds: string[];
}

/** /admin/collections: title, hero image, story, pick products, order. */
export function CollectionsAdmin() {
  const { data, setData, error } = useAdminData<{ collections: AdminCollection[] }>(
    '/admin/collections',
  );
  const products = useAdminData<Paged<AdminProductRow>>('/admin/products?status=active&limit=50');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pick, setPick] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const names = new Map((products.data?.items ?? []).map((p) => [p.id, p.name]));

  const run = (fn: () => Promise<{ collections: AdminCollection[] }>) => {
    setBusy(true);
    setMessage(null);
    fn()
      .then((d) => {
        setData(d);
        setDraft(null);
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
    if (!draft) return;
    const parsed = collectionFormSchema.safeParse({ ...draft, sort: Number(draft.sort) || 0 });
    if (!parsed.success) {
      setErrors(zodErrors(parsed.error));
      return;
    }
    setErrors({});
    run(() =>
      draft.id
        ? api.put<{ collections: AdminCollection[] }>(`/admin/collections/${draft.id}`, parsed.data)
        : api.post<{ collections: AdminCollection[] }>('/admin/collections', parsed.data),
    );
  };

  const move = (i: number, d: -1 | 1) => {
    if (!draft) return;
    const ids = [...draft.productIds];
    const a = ids[i];
    const b = ids[i + d];
    if (a === undefined || b === undefined) return;
    ids[i] = b;
    ids[i + d] = a;
    setDraft({ ...draft, productIds: ids });
  };

  const matches = (products.data?.items ?? []).filter(
    (p) =>
      pick.trim().length > 1 &&
      p.name.toLowerCase().includes(pick.trim().toLowerCase()) &&
      !draft?.productIds.includes(p.id),
  );

  return (
    <AdminPage
      title="collections"
      actions={
        <Button
          variant="dark"
          size="sm"
          onClick={() => {
            setErrors({});
            setMessage(null);
            setDraft({
              id: null,
              title: '',
              slug: '',
              story: '',
              heroImage: null,
              sort: '0',
              isVisible: true,
              productIds: [],
            });
          }}
        >
          new collection
        </Button>
      }
    >
      <ErrorNote message={error} />
      {!data ? (
        <Loading />
      ) : (
        <Table label="Collections" head={['order', 'title', 'pieces', 'shown', '']}>
          {data.collections.map((c) => (
            <tr key={c.id}>
              <Td>{c.sort}</Td>
              <Td>
                {c.title}
                <span className="block text-[12px] text-cocoa-700">/collections/{c.slug}</span>
              </Td>
              <Td>{c.productIds.length}</Td>
              <Td>
                <StatusPill tone={c.isVisible ? 'good' : 'plain'}>
                  {c.isVisible ? 'shown' : 'hidden'}
                </StatusPill>
              </Td>
              <Td className="whitespace-nowrap">
                <Button
                  variant="line"
                  size="sm"
                  onClick={() => {
                    setErrors({});
                    setMessage(null);
                    setDraft({ ...c, sort: String(c.sort) });
                  }}
                >
                  edit<span className="sr-only"> {c.title}</span>
                </Button>{' '}
                <Button
                  variant="line"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    run(() =>
                      api.delete<{ collections: AdminCollection[] }>(`/admin/collections/${c.id}`),
                    );
                  }}
                >
                  delete<span className="sr-only"> {c.title}</span>
                </Button>
              </Td>
            </tr>
          ))}
        </Table>
      )}
      <Dialog
        open={draft !== null}
        onOpenChange={(o) => {
          if (!o) setDraft(null);
        }}
        title={draft?.id ? 'edit collection' : 'new collection'}
        width={640}
      >
        {draft ? (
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
              id="col-title"
              label="title"
              value={draft.title}
              error={errors.title}
              onChange={(e) => {
                setDraft({ ...draft, title: e.target.value });
              }}
            />
            <Input
              id="col-slug"
              label="slug"
              value={draft.slug}
              error={errors.slug}
              hint={`/collections/${draft.slug || '…'}`}
              onChange={(e) => {
                setDraft({ ...draft, slug: e.target.value });
              }}
            />
            <Textarea
              id="col-story"
              label="story"
              className="min-h-[80px] rounded-[18px] py-3"
              value={draft.story}
              onChange={(e) => {
                setDraft({ ...draft, story: e.target.value });
              }}
            />
            <Input
              id="col-sort"
              label="order"
              inputMode="numeric"
              value={draft.sort}
              onChange={(e) => {
                setDraft({ ...draft, sort: e.target.value.replace(/\D/g, '') });
              }}
            />
            <Checkbox
              checked={draft.isVisible}
              onCheckedChange={(v) => {
                setDraft({ ...draft, isVisible: v });
              }}
              label="show in the shop"
            />
            <MediaField
              label="hero image"
              folder="collections"
              max={1}
              value={draft.heroImage ? [draft.heroImage] : []}
              onChange={(u) => {
                setDraft({ ...draft, heroImage: u[0] ?? null });
              }}
            />
            <fieldset className="m-0 border-0 p-0">
              <legend className="field-label p-0">pieces, in order</legend>
              <ol className="m-0 flex list-decimal flex-col gap-1 pl-5 text-[14px]">
                {draft.productIds.map((id, i) => (
                  <li key={id}>
                    <span className="inline-flex w-full items-center justify-between gap-2">
                      {names.get(id) ?? 'a product not on sale'}
                      <span className="flex">
                        <button
                          type="button"
                          className="ico size-8"
                          aria-label="Move earlier"
                          disabled={i === 0}
                          onClick={() => {
                            move(i, -1);
                          }}
                        >
                          <ArrowUp aria-hidden size={14} />
                        </button>
                        <button
                          type="button"
                          className="ico size-8"
                          aria-label="Move later"
                          disabled={i === draft.productIds.length - 1}
                          onClick={() => {
                            move(i, 1);
                          }}
                        >
                          <ArrowDown aria-hidden size={14} />
                        </button>
                        <button
                          type="button"
                          className="ico size-8"
                          aria-label={`Remove ${names.get(id) ?? 'product'}`}
                          onClick={() => {
                            setDraft({
                              ...draft,
                              productIds: draft.productIds.filter((x) => x !== id),
                            });
                          }}
                        >
                          <X aria-hidden size={14} />
                        </button>
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
              <Input
                id="col-pick"
                label="add a piece (type its name)"
                wrapperClassName="mt-2"
                value={pick}
                onChange={(e) => {
                  setPick(e.target.value);
                }}
              />
              {matches.length ? (
                <ul className="m-0 mt-1 flex list-none flex-col p-0">
                  {matches.slice(0, 6).map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        className="min-h-11 w-full rounded-[10px] border-0 bg-transparent px-3 text-left text-[14px] hover:bg-blush"
                        onClick={() => {
                          setDraft({ ...draft, productIds: [...draft.productIds, p.id] });
                          setPick('');
                        }}
                      >
                        + {p.name}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </fieldset>
            <Button type="submit" variant="dark" disabled={busy}>
              {busy ? 'saving…' : 'save'}
            </Button>
          </form>
        ) : null}
      </Dialog>
    </AdminPage>
  );
}
