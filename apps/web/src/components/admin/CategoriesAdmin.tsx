'use client';

import { categoryFormSchema, type AdminCategory } from '@bb/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Field';
import { Dialog } from '@/components/ui/Overlay';
import { api } from '@/lib/api';
import { apiErrors, zodErrors, type FieldErrors } from '@/lib/forms';
import { MediaField } from './MediaField';
import { AdminPage, ErrorNote, Loading, StatusPill, Table, Td, useAdminData } from './ui';

interface Draft {
  id: string | null;
  name: string;
  slug: string;
  sort: string;
  isVisible: boolean;
  heroImage: string | null;
}

/** /admin/categories: create, edit, order, hide, delete when empty. */
export function CategoriesAdmin() {
  const { data, setData, error } = useAdminData<{ categories: AdminCategory[] }>(
    '/admin/categories',
  );
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = (fn: () => Promise<{ categories: AdminCategory[] }>, close = true) => {
    setBusy(true);
    setMessage(null);
    fn()
      .then((d) => {
        setData(d);
        if (close) setDraft(null);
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
    const parsed = categoryFormSchema.safeParse({
      name: draft.name,
      slug: draft.slug,
      sort: Number(draft.sort) || 0,
      isVisible: draft.isVisible,
      heroImage: draft.heroImage,
    });
    if (!parsed.success) {
      setErrors(zodErrors(parsed.error));
      return;
    }
    setErrors({});
    run(() =>
      draft.id
        ? api.put<{ categories: AdminCategory[] }>(`/admin/categories/${draft.id}`, parsed.data)
        : api.post<{ categories: AdminCategory[] }>('/admin/categories', parsed.data),
    );
  };

  return (
    <AdminPage
      title="categories"
      intro="The order here is the order in the shop menu and the home page tiles."
      actions={
        <Button
          variant="dark"
          size="sm"
          onClick={() => {
            setErrors({});
            setMessage(null);
            setDraft({
              id: null,
              name: '',
              slug: '',
              sort: String(data?.categories.length ?? 0),
              isVisible: true,
              heroImage: null,
            });
          }}
        >
          new category
        </Button>
      }
    >
      <ErrorNote message={error ?? (draft ? null : message)} />
      {!data ? (
        <Loading />
      ) : (
        <Table label="Categories" head={['order', 'name', 'products', 'shown', '']}>
          {data.categories.map((c) => (
            <tr key={c.id}>
              <Td>{c.sort}</Td>
              <Td>
                {c.name}
                <span className="block text-[12px] text-cocoa-700">/shop/{c.slug}</span>
              </Td>
              <Td>{c.productCount}</Td>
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
                  edit<span className="sr-only"> {c.name}</span>
                </Button>{' '}
                <Button
                  variant="line"
                  size="sm"
                  disabled={busy || c.productCount > 0}
                  title={c.productCount > 0 ? 'Only empty categories can be deleted' : undefined}
                  onClick={() => {
                    run(
                      () =>
                        api.delete<{ categories: AdminCategory[] }>(`/admin/categories/${c.id}`),
                      false,
                    );
                  }}
                >
                  delete<span className="sr-only"> {c.name}</span>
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
        title={draft?.id ? 'edit category' : 'new category'}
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
              id="c-name"
              label="name"
              value={draft.name}
              error={errors.name}
              onChange={(e) => {
                setDraft({ ...draft, name: e.target.value });
              }}
            />
            <Input
              id="c-slug"
              label="slug"
              value={draft.slug}
              error={errors.slug}
              hint={`/shop/${draft.slug || '…'}`}
              onChange={(e) => {
                setDraft({ ...draft, slug: e.target.value });
              }}
            />
            <Input
              id="c-sort"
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
              label="arch image"
              folder="categories"
              max={1}
              value={draft.heroImage ? [draft.heroImage] : []}
              onChange={(u) => {
                setDraft({ ...draft, heroImage: u[0] ?? null });
              }}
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
