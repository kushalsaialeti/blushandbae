'use client';

/** Pick lists for the content editor, from the public catalogue (any admin can read it). */
import type { CategorySummary, CollectionSummary, Paged, ProductSummary } from '@bb/shared';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { api } from '@/lib/api';
import { fieldId, useDraft } from './fields';

export interface CatalogOptions {
  categories: CategorySummary[];
  collections: CollectionSummary[];
}

export function useCatalogOptions(): CatalogOptions {
  const [options, setOptions] = useState<CatalogOptions>({ categories: [], collections: [] });
  useEffect(() => {
    let live = true;
    void Promise.all([
      api.get<{ categories: CategorySummary[] }>('/catalog/categories'),
      api.get<{ collections: CollectionSummary[] }>('/catalog/collections'),
    ])
      .then(([a, b]) => {
        if (live) setOptions({ categories: a.categories, collections: b.collections });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return options;
}

/** Choose up to `max` products by searching; stored as their slugs. */
export function ProductSlugsField({
  path,
  label,
  max,
}: {
  path: string;
  label: string;
  max: number;
}) {
  const d = useDraft();
  const raw = d.get(path);
  const slugs = Array.isArray(raw) ? raw.filter((s): s is string => typeof s === 'string') : [];
  const [q, setQ] = useState('');
  const [found, setFound] = useState<ProductSummary[]>([]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    let live = true;
    const t = setTimeout(() => {
      api
        .get<Paged<ProductSummary>>(`/catalog/products?q=${encodeURIComponent(term)}&limit=6`)
        .then((r) => {
          if (live) setFound(r.items);
        })
        .catch(() => undefined);
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);

  const error = d.error(path);
  return (
    <fieldset
      id={fieldId(d.full(path))}
      tabIndex={-1}
      className="m-0 flex flex-col gap-2 border-0 p-0"
    >
      <legend className="field-label p-0">{label}</legend>
      {slugs.length ? (
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {slugs.map((s) => (
            <li key={s} className="chip h-auto gap-2 py-1.5">
              {s}
              <button
                type="button"
                className="min-h-11 px-2 text-rose underline"
                aria-label={`Remove ${s}`}
                onClick={() => {
                  d.set(
                    path,
                    slugs.filter((x) => x !== s),
                  );
                }}
              >
                remove
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted m-0 text-[13px]">None picked yet.</p>
      )}
      {error ? (
        <span className="field-error" role="alert">
          {error}
        </span>
      ) : null}
      {slugs.length < max ? (
        <>
          <Input
            id={`${fieldId(d.full(path))}-search`}
            label="find a product"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              if (e.target.value.trim().length < 2) setFound([]);
            }}
            hint="type at least 2 letters of its name"
          />
          {found.length ? (
            <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label="Matching products">
              {found
                .filter((p) => !slugs.includes(p.slug))
                .map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2">
                    <span className="text-[14px]">{p.name}</span>
                    <Button
                      variant="line"
                      size="sm"
                      onClick={() => {
                        d.set(path, [...slugs, p.slug].slice(0, max));
                        setQ('');
                        setFound([]);
                      }}
                    >
                      pick<span className="sr-only"> {p.name}</span>
                    </Button>
                  </li>
                ))}
            </ul>
          ) : null}
        </>
      ) : null}
    </fieldset>
  );
}
