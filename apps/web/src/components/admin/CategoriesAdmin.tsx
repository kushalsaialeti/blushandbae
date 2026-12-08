'use client';

import {
  CATEGORY_ICONS,
  categoryFormSchema,
  type AdminCategory,
  type CategoryIcon as IconName,
} from '@bb/shared';
import { useState } from 'react';
import { CategoryIcon } from '@/components/brand/CategoryIcon';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input, Textarea } from '@/components/ui/Field';
import { Dialog } from '@/components/ui/Overlay';
import { Select } from '@/components/ui/Select';
import { api } from '@/lib/api';
import { apiErrors, zodErrors, type FieldErrors } from '@/lib/forms';
import { MediaField } from './MediaField';
import { SortableList } from './SortableList';
import { AdminPage, ErrorNote, Loading, StatusPill, useAdminData } from './ui';

const NONE = 'none';

interface Draft {
  id: string | null;
  name: string;
  slug: string;
  sort: number;
  isVisible: boolean;
  heroImage: string | null;
  parentId: string | null;
  icon: IconName | null;
  description: string;
}

/** Top-level categories a category may sit under (not itself; none if it has its own children). */
export function parentChoices(all: readonly AdminCategory[], id: string | null): AdminCategory[] {
  if (id && all.some((c) => c.parentId === id)) return [];
  return all.filter((c) => c.parentId === null && c.id !== id);
}

/** /admin/categories: create, edit, nest one level, put in order, hide, delete when empty. */
export function CategoriesAdmin() {
  const { data, setData, error } = useAdminData<{ categories: AdminCategory[] }>(
    '/admin/categories',
  );
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const all = data?.categories ?? [];
  const nameOf = (id: string | null) => all.find((c) => c.id === id)?.name ?? '';

  const run = (fn: () => Promise<{ categories: AdminCategory[] }>, close = true) => {
    setBusy(true);
    setMessage(null);
    setNotice(null);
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

  const reorder = (next: AdminCategory[]) => {
    if (!data) return;
    const before = data;
    setData({ categories: next.map((c, sort) => ({ ...c, sort })) });
    setMessage(null);
    api
      .put<{ categories: AdminCategory[] }>('/admin/categories/order', {
        ids: next.map((c) => c.id),
      })
      .then((d) => {
        setData(d);
        setNotice('Order saved.');
      })
      .catch((err: unknown) => {
        setData(before);
        setMessage(apiErrors(err).message);
      });
  };

  const save = () => {
    if (!draft) return;
    const parsed = categoryFormSchema.safeParse({
      name: draft.name,
      slug: draft.slug,
      sort: draft.sort,
      isVisible: draft.isVisible,
      heroImage: draft.heroImage,
      parentId: draft.parentId,
      icon: draft.icon,
      description: draft.description,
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

  const open = (d: Draft) => {
    setErrors({});
    setMessage(null);
    setNotice(null);
    setDraft(d);
  };

  const parents = draft ? parentChoices(all, draft.id) : [];
  const hasChildren = Boolean(draft?.id && all.some((c) => c.parentId === draft.id));

  return (
    <AdminPage
      title="categories"
      intro="The order here is the order in the shop menu and the home page tiles. A category can sit under a top-level one; the parent’s page then shows both."
      actions={
        <Button
          variant="dark"
          size="sm"
          onClick={() => {
            open({
              id: null,
              name: '',
              slug: '',
              sort: all.length,
              isVisible: true,
              heroImage: null,
              parentId: null,
              icon: null,
              description: '',
            });
          }}
        >
          new category
        </Button>
      }
    >
      <ErrorNote message={error ?? (draft ? null : message)} />
      <p role="status" className="m-0 min-h-5 text-[13px] text-sage">
        {notice}
      </p>
      {!data ? (
        <Loading />
      ) : (
        <SortableList
          ariaLabel="Categories, in shop order"
          items={all}
          idOf={(c) => c.id}
          labelOf={(c) => c.name}
          onChange={reorder}
          renderItem={(c) => {
            const children = all.filter((x) => x.parentId === c.id).length;
            const blocked = c.productCount > 0 || children > 0;
            return (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-1">
                <div className="flex min-w-0 flex-[1_1_180px] items-center gap-2">
                  <span className="text-cocoa-700">
                    <CategoryIcon name={c.icon} />
                  </span>
                  <div className="min-w-0">
                    <span className="font-medium text-ink">{c.name}</span>
                    <span className="block text-[12px] text-cocoa-700">
                      /shop/{c.slug}
                      {c.parentId ? ` · under ${nameOf(c.parentId)}` : ''}
                    </span>
                  </div>
                </div>
                <span className="text-[13px] text-cocoa-700">
                  {c.productCount} live {c.productCount === 1 ? 'product' : 'products'}
                </span>
                <StatusPill tone={c.isVisible ? 'good' : 'plain'}>
                  {c.isVisible ? 'shown' : 'hidden'}
                </StatusPill>
                <span className="flex gap-2">
                  <Button
                    variant="line"
                    size="sm"
                    onClick={() => {
                      open({ ...c });
                    }}
                  >
                    edit<span className="sr-only"> {c.name}</span>
                  </Button>
                  <Button
                    variant="line"
                    size="sm"
                    disabled={busy || blocked}
                    title={
                      children > 0
                        ? 'Move or delete its sub-categories first'
                        : c.productCount > 0
                          ? 'Only empty categories can be deleted'
                          : undefined
                    }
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
                </span>
              </div>
            );
          }}
        />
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
            <Select
              label="sits under"
              triggerClassName="min-w-0 w-full"
              value={draft.parentId ?? NONE}
              error={errors.parentId}
              options={[
                { value: NONE, label: 'nothing (top level)' },
                ...parents.map((p) => ({ value: p.id, label: p.name })),
              ]}
              onValueChange={(v) => {
                setDraft({ ...draft, parentId: v === NONE ? null : v });
              }}
            />
            {hasChildren ? (
              <p className="m-0 text-[13px] text-cocoa-700">
                It has sub-categories, so it stays at the top level.
              </p>
            ) : null}
            <Select
              label="icon"
              triggerClassName="min-w-0 w-full"
              value={draft.icon ?? NONE}
              error={errors.icon}
              options={[
                { value: NONE, label: 'no icon' },
                ...CATEGORY_ICONS.map((i) => ({ value: i, label: i })),
              ]}
              onValueChange={(v) => {
                setDraft({ ...draft, icon: v === NONE ? null : v });
              }}
            />
            <Textarea
              id="c-description"
              label="description"
              rows={3}
              maxLength={300}
              value={draft.description}
              error={errors.description}
              hint="For search engines, and the page intro when the website content has none."
              onChange={(e) => {
                setDraft({ ...draft, description: e.target.value });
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
