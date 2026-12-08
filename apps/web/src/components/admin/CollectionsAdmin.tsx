'use client';

import {
  COLLECTION_RULE_SORTS,
  collectionFormSchema,
  collectionRulesSchema,
  type AdminCategory,
  type AdminCollection,
  type AdminProductRow,
  type CollectionKind,
  type CollectionRuleSort,
  type Paged,
  type Paise,
} from '@bb/shared';
import { X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input, Textarea } from '@/components/ui/Field';
import { Dialog } from '@/components/ui/Overlay';
import { Select } from '@/components/ui/Select';
import { api } from '@/lib/api';
import { apiErrors, zodErrors, type FieldErrors } from '@/lib/forms';
import { MediaField } from './MediaField';
import { SortableList } from './SortableList';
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

const IST_MS = 330 * 60 * 1000;

/** A stored time as the value of a date-and-time field, in India time. */
export function istInput(iso: string | null): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  return Number.isNaN(t) ? '' : new Date(t + IST_MS).toISOString().slice(0, 16);
}

/** A date-and-time field's value (India time) as an ISO time; '' is no time. */
export function isoFromIst(text: string): string | null {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text) ? `${text}:00+05:30` : null;
}

/** "12 Dec 2026, 18:00" in India time. */
export function istLabel(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}

/** "from … to …" for a collection's dates ('' when it has none). */
export function windowLabel(c: { startsAt: string | null; endsAt: string | null }): string {
  if (c.startsAt && c.endsAt) return `${istLabel(c.startsAt)} to ${istLabel(c.endsAt)}`;
  if (c.startsAt) return `from ${istLabel(c.startsAt)}`;
  if (c.endsAt) return `until ${istLabel(c.endsAt)}`;
  return '';
}

/** "Bow, satin" → ["bow", "satin"]. */
export function tagsFromText(text: string): string[] {
  return [
    ...new Set(
      text
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
}

const SORT_LABELS: Record<CollectionRuleSort, string> = {
  featured: 'featured first',
  newest: 'newest first',
  price_asc: 'price, low to high',
  price_desc: 'price, high to low',
};

interface RulesDraft {
  categoryIds: string[];
  tags: string;
  minPrice: Paise | null;
  maxPrice: Paise | null;
  inStockOnly: boolean;
  addedAfter: string;
  sort: CollectionRuleSort;
  limit: string;
}

const NO_RULES: RulesDraft = {
  categoryIds: [],
  tags: '',
  minPrice: null,
  maxPrice: null,
  inStockOnly: false,
  addedAfter: '',
  sort: 'featured',
  limit: '48',
};

interface Draft {
  id: string | null;
  title: string;
  slug: string;
  story: string;
  heroImage: string | null;
  sort: string;
  isVisible: boolean;
  kind: CollectionKind;
  productIds: string[];
  rules: RulesDraft;
  startsAt: string;
  endsAt: string;
}

function draftOf(c: AdminCollection): Draft {
  const r = c.rules;
  return {
    id: c.id,
    title: c.title,
    slug: c.slug,
    story: c.story,
    heroImage: c.heroImage,
    sort: String(c.sort),
    isVisible: c.isVisible,
    kind: c.kind,
    productIds: c.productIds,
    rules: r
      ? {
          ...r,
          tags: r.tags.join(', '),
          addedAfter: r.addedAfter ?? '',
          limit: String(r.limit),
        }
      : NO_RULES,
    startsAt: istInput(c.startsAt),
    endsAt: istInput(c.endsAt),
  };
}

function rulesInput(r: RulesDraft) {
  return {
    categoryIds: r.categoryIds,
    tags: tagsFromText(r.tags),
    minPrice: r.minPrice,
    maxPrice: r.maxPrice,
    inStockOnly: r.inStockOnly,
    addedAfter: r.addedAfter || null,
    sort: r.sort,
    limit: Number(r.limit) || 48,
  };
}

/** Rule errors come back as rules.tags etc.; the rules editor shows them by field name. */
function ruleErrors(errors: FieldErrors): FieldErrors {
  const out: FieldErrors = {};
  for (const [k, v] of Object.entries(errors)) {
    if (k.startsWith('rules.')) out[k.slice(6)] = v;
    else if (k === 'rules') out.tags = v;
  }
  return out;
}

interface Preview {
  total: number;
  sample: { id: string; name: string }[];
}

function RulesEditor({
  rules,
  onChange,
  categories,
  errors,
}: {
  rules: RulesDraft;
  onChange: (r: RulesDraft) => void;
  categories: AdminCategory[];
  errors: FieldErrors;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const set = (patch: Partial<RulesDraft>) => {
    setPreview(null);
    onChange({ ...rules, ...patch });
  };
  const check = () => {
    const parsed = collectionRulesSchema.safeParse(rulesInput(rules));
    if (!parsed.success) {
      setPreview(null);
      setPreviewError(parsed.error.issues[0]?.message ?? 'Check the rules.');
      return;
    }
    setChecking(true);
    setPreviewError(null);
    api
      .post<Preview>('/admin/collections/preview', parsed.data)
      .then(setPreview)
      .catch((err: unknown) => {
        setPreviewError(apiErrors(err).message);
      })
      .finally(() => {
        setChecking(false);
      });
  };

  return (
    <fieldset className="m-0 flex flex-col gap-3 rounded-[18px] border border-line p-4">
      <legend className="field-label px-1">rules (live products that match all of them)</legend>
      <fieldset className="m-0 border-0 p-0">
        <legend className="field-label p-0">in these categories (any)</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          {categories.map((c) => (
            <Checkbox
              key={c.id}
              checked={rules.categoryIds.includes(c.id)}
              onCheckedChange={(on) => {
                set({
                  categoryIds: on
                    ? [...rules.categoryIds, c.id]
                    : rules.categoryIds.filter((x) => x !== c.id),
                });
              }}
              label={c.parentId ? `${c.name} (sub-category)` : c.name}
            />
          ))}
        </div>
      </fieldset>
      <Input
        id="rule-tags"
        label="with any of these tags"
        hint="Separate tags with commas."
        value={rules.tags}
        error={errors.tags}
        onChange={(e) => {
          set({ tags: e.target.value });
        }}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <RupeeInput
          id="rule-min"
          label="lowest price"
          allowEmpty
          value={rules.minPrice}
          error={errors.minPrice}
          onChange={(p) => {
            set({ minPrice: p });
          }}
        />
        <RupeeInput
          id="rule-max"
          label="highest price"
          allowEmpty
          value={rules.maxPrice}
          error={errors.maxPrice}
          onChange={(p) => {
            set({ maxPrice: p });
          }}
        />
      </div>
      <Input
        id="rule-after"
        type="date"
        label="added on or after"
        hint="Leave empty for any date."
        value={rules.addedAfter}
        error={errors.addedAfter}
        onChange={(e) => {
          set({ addedAfter: e.target.value });
        }}
      />
      <Checkbox
        checked={rules.inStockOnly}
        onCheckedChange={(v) => {
          set({ inStockOnly: v });
        }}
        label="only what’s in stock"
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <Select
          label="order"
          value={rules.sort}
          options={COLLECTION_RULE_SORTS.map((s) => ({ value: s, label: SORT_LABELS[s] }))}
          triggerClassName="min-w-0 w-full"
          onValueChange={(v) => {
            set({ sort: v });
          }}
        />
        <Input
          id="rule-limit"
          label="show at most"
          inputMode="numeric"
          value={rules.limit}
          error={errors.limit}
          onChange={(e) => {
            set({ limit: e.target.value.replace(/\D/g, '') });
          }}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Button type="button" variant="line" size="sm" disabled={checking} onClick={check}>
          {checking ? 'checking…' : 'show what matches'}
        </Button>
        <div role="status" className="text-[13px]">
          {previewError ? <span className="text-rose">{previewError}</span> : null}
          {preview ? (
            <>
              <p className="m-0 text-ink">
                {preview.total === 0
                  ? 'Nothing matches yet.'
                  : `${String(preview.total)} ${preview.total === 1 ? 'product matches' : 'products match'} now.`}
              </p>
              {preview.sample.length ? (
                <ul className="m-0 mt-1 list-disc pl-5 text-cocoa-700">
                  {preview.sample.map((p) => (
                    <li key={p.id}>{p.name}</li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
    </fieldset>
  );
}

/** /admin/collections: hand-picked or rule-based, with optional dates, story and hero image. */
export function CollectionsAdmin() {
  const { data, setData, error } = useAdminData<{ collections: AdminCollection[] }>(
    '/admin/collections',
  );
  const cats = useAdminData<{ categories: AdminCategory[] }>('/admin/categories');
  const live = useAdminData<Paged<AdminProductRow>>('/admin/products?status=active&limit=50');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pick, setPick] = useState('');
  const term = pick.trim();
  const found = useAdminData<Paged<AdminProductRow>>(
    term.length > 1 ? `/admin/products?status=active&limit=8&q=${encodeURIComponent(term)}` : null,
  );
  const [picked, setPicked] = useState<Map<string, string>>(new Map());
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const names = new Map([
    ...(live.data?.items ?? []).map((p): [string, string] => [p.id, p.name]),
    ...picked,
  ]);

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
    const starts = isoFromIst(draft.startsAt);
    const ends = isoFromIst(draft.endsAt);
    const local: FieldErrors = {};
    if (draft.startsAt && !starts) local.startsAt = 'Pick a date and time.';
    if (draft.endsAt && !ends) local.endsAt = 'Pick a date and time.';
    const parsed = collectionFormSchema.safeParse({
      title: draft.title,
      slug: draft.slug,
      story: draft.story,
      heroImage: draft.heroImage,
      sort: Number(draft.sort) || 0,
      isVisible: draft.isVisible,
      kind: draft.kind,
      productIds: draft.kind === 'manual' ? draft.productIds : [],
      rules: draft.kind === 'rule' ? rulesInput(draft.rules) : null,
      startsAt: starts,
      endsAt: ends,
    });
    if (!parsed.success || Object.keys(local).length) {
      setErrors({ ...(parsed.success ? {} : zodErrors(parsed.error)), ...local });
      return;
    }
    setErrors({});
    run(() =>
      draft.id
        ? api.put<{ collections: AdminCollection[] }>(`/admin/collections/${draft.id}`, parsed.data)
        : api.post<{ collections: AdminCollection[] }>('/admin/collections', parsed.data),
    );
  };

  const matches = (found.data?.items ?? []).filter((p) => !draft?.productIds.includes(p.id));

  return (
    <AdminPage
      title="collections"
      intro="Hand-pick pieces in the order you want, or let rules fill a collection with whatever matches. Dates are India time; outside them the collection is hidden."
      actions={
        <Button
          variant="dark"
          size="sm"
          onClick={() => {
            setErrors({});
            setMessage(null);
            setPick('');
            setDraft({
              id: null,
              title: '',
              slug: '',
              story: '',
              heroImage: null,
              sort: '0',
              isVisible: true,
              kind: 'manual',
              productIds: [],
              rules: NO_RULES,
              startsAt: '',
              endsAt: '',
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
          {data.collections.map((c) => {
            const dates = windowLabel(c);
            return (
              <tr key={c.id}>
                <Td>{c.sort}</Td>
                <Td>
                  {c.title}
                  <span className="block text-[12px] text-cocoa-700">
                    /collections/{c.slug}
                    {c.kind === 'rule' ? ' · by rules' : ''}
                  </span>
                  {dates ? <span className="block text-[12px] text-cocoa-700">{dates}</span> : null}
                </Td>
                <Td>{c.productCount}</Td>
                <Td>
                  <StatusPill tone={c.showing ? 'good' : 'plain'}>
                    {c.showing ? 'showing' : c.isVisible ? 'outside its dates' : 'hidden'}
                  </StatusPill>
                </Td>
                <Td className="whitespace-nowrap">
                  <Button
                    variant="line"
                    size="sm"
                    onClick={() => {
                      setErrors({});
                      setMessage(null);
                      setPick('');
                      setDraft(draftOf(c));
                    }}
                  >
                    edit<span className="sr-only"> {c.title}</span>
                  </Button>{' '}
                  <Link href={`/admin/collections/${c.id}/landing`} className="btn btn-line btn-sm">
                    landing page<span className="sr-only"> for {c.title}</span>
                  </Link>{' '}
                  <Button
                    variant="line"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      run(() =>
                        api.delete<{ collections: AdminCollection[] }>(
                          `/admin/collections/${c.id}`,
                        ),
                      );
                    }}
                  >
                    delete<span className="sr-only"> {c.title}</span>
                  </Button>
                </Td>
              </tr>
            );
          })}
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
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                id="col-starts"
                type="datetime-local"
                label="show from (India time)"
                hint="Leave empty to show now."
                value={draft.startsAt}
                error={errors.startsAt}
                onChange={(e) => {
                  setDraft({ ...draft, startsAt: e.target.value });
                }}
              />
              <Input
                id="col-ends"
                type="datetime-local"
                label="show until (India time)"
                hint="Leave empty to keep it up."
                value={draft.endsAt}
                error={errors.endsAt}
                onChange={(e) => {
                  setDraft({ ...draft, endsAt: e.target.value });
                }}
              />
            </div>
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
            <Select
              label="pieces"
              triggerClassName="min-w-0 w-full"
              value={draft.kind}
              options={[
                { value: 'manual', label: 'hand-picked, in my order' },
                { value: 'rule', label: 'whatever matches rules' },
              ]}
              onValueChange={(v) => {
                setDraft({ ...draft, kind: v });
              }}
            />
            {draft.kind === 'rule' ? (
              <RulesEditor
                rules={draft.rules}
                categories={cats.data?.categories ?? []}
                errors={ruleErrors(errors)}
                onChange={(rules) => {
                  setDraft({ ...draft, rules });
                }}
              />
            ) : (
              <fieldset className="m-0 border-0 p-0">
                <legend className="field-label p-0">pieces, in order</legend>
                {draft.productIds.length ? (
                  <SortableList
                    ariaLabel="Pieces in this collection"
                    items={draft.productIds}
                    idOf={(id) => id}
                    labelOf={(id) => names.get(id) ?? 'a product not on sale'}
                    onChange={(ids) => {
                      setDraft({ ...draft, productIds: ids });
                    }}
                    renderItem={(id) => (
                      <span className="flex items-center justify-between gap-2 text-[14px]">
                        {names.get(id) ?? 'a product not on sale'}
                        <button
                          type="button"
                          className="ico size-11 shrink-0"
                          aria-label={`Remove ${names.get(id) ?? 'product'}`}
                          onClick={() => {
                            setDraft({
                              ...draft,
                              productIds: draft.productIds.filter((x) => x !== id),
                            });
                          }}
                        >
                          <X aria-hidden size={14} strokeWidth={1.6} />
                        </button>
                      </span>
                    )}
                  />
                ) : (
                  <p className="m-0 text-[13px] text-cocoa-700">No pieces yet.</p>
                )}
                <Input
                  id="col-pick"
                  label="add a piece (type its name or SKU)"
                  wrapperClassName="mt-2"
                  value={pick}
                  onChange={(e) => {
                    setPick(e.target.value);
                  }}
                />
                {term.length > 1 && matches.length ? (
                  <ul className="m-0 mt-1 flex list-none flex-col p-0">
                    {matches.map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          className="min-h-11 w-full rounded-[10px] border-0 bg-transparent px-3 text-left text-[14px] hover:bg-blush"
                          onClick={() => {
                            setPicked(new Map(picked).set(p.id, p.name));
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
            )}
            <Button type="submit" variant="dark" disabled={busy}>
              {busy ? 'saving…' : 'save'}
            </Button>
          </form>
        ) : null}
      </Dialog>
    </AdminPage>
  );
}
