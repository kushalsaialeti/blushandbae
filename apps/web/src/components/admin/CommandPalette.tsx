'use client';

import type { AdminProductRow, Paged } from '@bb/shared';
import { CornerDownLeft } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useState, type KeyboardEvent } from 'react';
import { Dialog } from '@/components/ui/Overlay';
import { api } from '@/lib/api';
import { quickActions, visibleGroups } from '@/lib/admin-nav';
import { can, useAdminSession } from '@/lib/admin-session';
import { cn } from '@/lib/cn';

export interface PaletteEntry {
  id: string;
  label: string;
  /** Where it lives ("catalogue", "action", "product · draft"). */
  hint: string;
  href: string;
}

/** Entries whose label or hint contains every typed word (any order, any case). */
export function filterEntries(entries: readonly PaletteEntry[], query: string): PaletteEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...entries];
  return entries.filter((e) => {
    const text = `${e.label} ${e.hint}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

const PRODUCT_SEARCH_MIN = 2;
const PRODUCT_SEARCH_DELAY = 250;

/**
 * Ctrl/⌘ K: jump to any admin page, run a quick action or open a product by name or SKU.
 * Only what the signed-in admin can open is listed (the API checks again).
 */
export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const admin = useAdminSession((s) => s.admin);
  const ids = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [found, setFound] = useState<{ q: string; items: PaletteEntry[] } | null>(null);
  const searchProducts = can(admin, 'products');
  const trimmed = query.trim();

  const base = useMemo<PaletteEntry[]>(
    () => [
      ...visibleGroups(admin).flatMap((g) =>
        g.items.map((i) => ({ id: `page:${i.href}`, label: i.label, hint: g.label, href: i.href })),
      ),
      ...quickActions(admin).map((a) => ({
        id: `action:${a.id}`,
        label: a.label,
        hint: 'action',
        href: a.href,
      })),
    ],
    [admin],
  );

  useEffect(() => {
    if (!open || !searchProducts || trimmed.length < PRODUCT_SEARCH_MIN) return;
    let live = true;
    const timer = setTimeout(() => {
      api
        .get<Paged<AdminProductRow>>(
          `/admin/products?${new URLSearchParams({ q: trimmed, limit: '6' }).toString()}`,
        )
        .then((r) => {
          if (!live) return;
          setFound({
            q: trimmed,
            items: r.items.map((p) => ({
              id: `product:${p.id}`,
              label: p.name,
              hint: `product · ${p.status}`,
              href: `/admin/products/${p.id}`,
            })),
          });
        })
        .catch(() => {
          // Pages and actions still work; product matches just don't appear.
          if (live) setFound({ q: trimmed, items: [] });
        });
    }, PRODUCT_SEARCH_DELAY);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [open, searchProducts, trimmed]);

  const products =
    searchProducts && trimmed.length >= PRODUCT_SEARCH_MIN && found?.q === trimmed
      ? found.items
      : [];
  const searching = searchProducts && trimmed.length >= PRODUCT_SEARCH_MIN && found?.q !== trimmed;
  const results = [...filterEntries(base, query), ...products];
  const current = results.length ? Math.min(active, results.length - 1) : -1;
  const optionId = (i: number) => `${ids}-option-${String(i)}`;

  const close = (next: boolean) => {
    if (!next) {
      setQuery('');
      setActive(0);
      setFound(null);
    }
    onOpenChange(next);
  };

  const go = (entry: PaletteEntry | undefined) => {
    if (!entry) return;
    close(false);
    router.push(entry.href);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!results.length) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((current + step + results.length) % results.length);
    } else if (e.key === 'Home' && results.length) {
      e.preventDefault();
      setActive(0);
    } else if (e.key === 'End' && results.length) {
      e.preventDefault();
      setActive(results.length - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      go(results[current]);
    }
  };

  return (
    <Dialog open={open} onOpenChange={close} title="search the admin" width={600}>
      <label htmlFor={`${ids}-input`} className="field-label">
        pages, actions{searchProducts ? ' and products' : ''}
      </label>
      <input
        id={`${ids}-input`}
        type="search"
        role="combobox"
        aria-expanded={results.length > 0}
        aria-controls={`${ids}-list`}
        aria-autocomplete="list"
        aria-activedescendant={current >= 0 ? optionId(current) : undefined}
        autoComplete="off"
        enterKeyHint="go"
        className="input w-full"
        placeholder={searchProducts ? 'try “coupons” or a product name' : 'try “orders”'}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
      />
      <p role="status" className="sr-only">
        {searching
          ? 'Searching products'
          : `${String(results.length)} ${results.length === 1 ? 'result' : 'results'}`}
      </p>
      {results.length ? (
        <ul
          id={`${ids}-list`}
          role="listbox"
          aria-label="Results"
          className="m-0 mt-3 flex max-h-[min(420px,55vh)] list-none flex-col gap-1 overflow-y-auto p-0"
        >
          {results.map((r, i) => (
            <li
              key={r.id}
              id={optionId(i)}
              role="option"
              aria-selected={i === current}
              onMouseMove={() => {
                if (i !== current) setActive(i);
              }}
              onClick={() => {
                go(r);
              }}
              className={cn(
                'flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-[12px] px-3 py-2 text-[15px]',
                i === current ? 'bg-blush' : '',
              )}
            >
              <span className="min-w-0 truncate">{r.label}</span>
              <span className="flex shrink-0 items-center gap-2 text-[12px] text-cocoa-700">
                {r.hint}
                {i === current ? <CornerDownLeft aria-hidden size={14} strokeWidth={1.6} /> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted m-0 mt-3 text-[14px]">
          {searching ? 'Searching products…' : `Nothing matches “${trimmed}”.`}
        </p>
      )}
    </Dialog>
  );
}
