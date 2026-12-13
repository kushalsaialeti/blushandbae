'use client';

import * as RadixDialog from '@radix-ui/react-dialog';
import { formatINR } from '@bb/shared';
import { Search, X } from 'lucide-react';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import { cn } from '@/lib/cn';
import { useReturnFocus } from '@/components/ui/Overlay';
import { duration, ease, scrimMotion } from '@/lib/motion';
import { DEFAULT_CONTENT } from '@bb/shared';
import {
  MIN_SUGGEST_CHARS,
  clearRecentSearches,
  readRecentSearches,
  rememberSearch,
  searchHref,
  type SearchSuggestions,
  type SuggestFn,
} from '@/lib/search';

export interface SearchPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  suggest: SuggestFn;
  /** Trending tags shown before typing (defaults to lib/navigation). */
  trending?: readonly string[];
}

interface Option {
  id: string;
  group: 'recent' | 'trending' | 'category' | 'product';
  label: string;
  /** Where Enter / click goes. */
  href: string;
  /** The query to remember (for query-style options). */
  query?: string;
  price?: number;
}

const DEBOUNCE_MS = 150;

/**
 * Search overlay from the header: recent searches, trending tags, and live suggestions
 * (categories + products) after 2 characters. Combobox semantics: ↑/↓ move, Enter opens,
 * Esc closes and returns focus to the search button.
 */
export function SearchPanel({
  open,
  onOpenChange,
  suggest,
  trending = DEFAULT_CONTENT.navigation.trendingSearches,
}: SearchPanelProps) {
  const reduced = useReducedMotion() ?? false;
  const focusReturn = useReturnFocus();
  const t = { duration: reduced ? duration.reduced : duration.hover, ease: ease.out };
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open ? (
          <RadixDialog.Portal forceMount>
            <RadixDialog.Overlay asChild forceMount>
              <m.div className="scrim fixed inset-0 z-50" {...scrimMotion(reduced)} />
            </RadixDialog.Overlay>
            <RadixDialog.Content {...focusReturn} asChild forceMount aria-describedby={undefined}>
              <m.div
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0, transition: t }}
                exit={{ opacity: 0, transition: t }}
                className="fixed inset-x-0 top-0 z-[51] max-h-[100dvh] overflow-y-auto rounded-b-[28px] bg-paper shadow-[var(--shadow-menu)] outline-none"
              >
                <RadixDialog.Title className="sr-only">Search blush &amp; bae</RadixDialog.Title>
                <SearchBody
                  suggest={suggest}
                  trending={trending}
                  onClose={() => {
                    onOpenChange(false);
                  }}
                />
              </m.div>
            </RadixDialog.Content>
          </RadixDialog.Portal>
        ) : null}
      </AnimatePresence>
    </RadixDialog.Root>
  );
}

function SearchBody({
  suggest,
  trending,
  onClose,
}: {
  suggest: SuggestFn;
  trending: readonly string[];
  onClose: () => void;
}) {
  const router = useRouter();
  const listId = useId();
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState<string[]>(() => readRecentSearches());
  const [results, setResults] = useState<{ q: string; data: SearchSuggestions } | null>(null);
  const [active, setActive] = useState(-1);

  const q = query.trim();
  const live = q.length >= MIN_SUGGEST_CHARS;

  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      suggest(q, controller.signal)
        .then((data) => {
          setResults({ q, data });
        })
        .catch((err: unknown) => {
          if (!controller.signal.aborted) {
            console.error('search suggestions failed', err);
            setResults({ q, data: { products: [], categories: [] } });
          }
        });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, live, suggest]);

  const current = live && results?.q === q ? results.data : null;
  const loading = live && !current;

  const options: Option[] = live
    ? [
        ...(current?.categories ?? []).map((c) => ({
          id: `c-${c.slug}`,
          group: 'category' as const,
          label: c.name,
          href: `/shop/${c.slug}`,
        })),
        ...(current?.products ?? []).map((p) => ({
          id: `p-${p.slug}`,
          group: 'product' as const,
          label: p.name,
          href: `/products/${p.slug}`,
          price: p.price,
        })),
      ]
    : [
        ...recent.map((r) => ({
          id: `r-${r}`,
          group: 'recent' as const,
          label: r,
          href: searchHref(r),
          query: r,
        })),
        ...trending.map((tag) => ({
          id: `t-${tag}`,
          group: 'trending' as const,
          label: tag,
          href: searchHref(tag),
          query: tag,
        })),
      ];

  const go = (href: string, remember?: string) => {
    if (remember) setRecent(rememberSearch(remember));
    onClose();
    router.push(href);
  };

  const choose = (option: Option) => {
    go(
      option.href,
      option.query ?? (option.group === 'product' || option.group === 'category' ? q : undefined),
    );
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (options.length) setActive((i) => (i + 1) % options.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (options.length) setActive((i) => (i <= 0 ? options.length - 1 : i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const option = active >= 0 ? options[active] : undefined;
      if (option) choose(option);
      else if (q) go(searchHref(q), q);
    } else if (e.key === 'Home' || e.key === 'End') {
      setActive(-1);
    }
  };

  const optionId = (o: Option) => `${listId}-${o.id}`;
  const activeOption = active >= 0 ? options[active] : undefined;
  const groups = (['recent', 'trending', 'category', 'product'] as const)
    .map((g) => ({ group: g, items: options.filter((o) => o.group === g) }))
    .filter((g) => g.items.length > 0);
  const GROUP_LABEL = {
    recent: 'recent searches',
    trending: 'trending',
    category: 'categories',
    product: 'products',
  } as const;

  return (
    <div className="page-x py-5 lg:py-7">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (q) go(searchHref(q), q);
        }}
        className="flex items-center gap-2"
      >
        <div className="flex h-[52px] flex-1 items-center gap-2.5 rounded-pill border border-line bg-paper px-5 focus-within:border-cocoa">
          <Search aria-hidden size={18} strokeWidth={1.6} className="text-cocoa-700" />
          <input
            type="text"
            role="combobox"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label="Search products and categories"
            aria-expanded={options.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={activeOption ? optionId(activeOption) : undefined}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(-1);
            }}
            onKeyDown={onKeyDown}
            placeholder="search “name tumbler”"
            enterKeyHint="search"
            className="h-full min-w-0 flex-1 border-0 bg-transparent text-[16px] outline-none placeholder:text-cocoa-700"
          />
          {query ? (
            <button
              type="button"
              className="ico -mr-3"
              aria-label="Clear search"
              onClick={() => {
                setQuery('');
                setActive(-1);
              }}
            >
              <X aria-hidden size={18} strokeWidth={1.6} />
            </button>
          ) : null}
        </div>
        <button type="button" className="ico" aria-label="Close search" onClick={onClose}>
          <X aria-hidden size={22} strokeWidth={1.6} />
        </button>
      </form>

      <div aria-live="polite" className="sr-only">
        {live && current
          ? `${options.length} suggestion${options.length === 1 ? '' : 's'}`
          : loading
            ? 'searching'
            : ''}
      </div>

      <div
        id={listId}
        role="listbox"
        aria-label="Suggestions"
        className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2"
      >
        {groups.map(({ group, items }) => (
          <div key={group} role="group" aria-labelledby={`${listId}-${group}`}>
            <div id={`${listId}-${group}`} className="eyebrow">
              {GROUP_LABEL[group]}
            </div>
            <div
              className={cn(
                'mt-2',
                group === 'trending' || group === 'recent'
                  ? 'flex flex-wrap gap-2'
                  : 'flex flex-col',
              )}
            >
              {items.map((o) => {
                const isActive = activeOption?.id === o.id;
                const chipStyle = group === 'trending' || group === 'recent';
                return (
                  <div
                    key={o.id}
                    id={optionId(o)}
                    role="option"
                    aria-selected={isActive}
                    tabIndex={-1}
                    onMouseDown={(e) => {
                      e.preventDefault();
                    }}
                    onClick={() => {
                      choose(o);
                    }}
                    onMouseEnter={() => {
                      setActive(options.indexOf(o));
                    }}
                    className={cn(
                      'cursor-pointer',
                      chipStyle
                        ? cn('chip', isActive && 'border-cocoa bg-blush')
                        : cn(
                            'flex min-h-11 items-center justify-between gap-4 rounded-[12px] px-3 py-2 text-[15px]',
                            isActive && 'bg-blush',
                          ),
                    )}
                  >
                    <span>{o.label}</span>
                    {o.price !== undefined ? (
                      <span className="price text-[14px]">{formatINR(o.price)}</span>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {!live && recent.length > 0 ? (
        <button
          type="button"
          className="mt-3 min-h-11 border-0 bg-transparent p-0 text-[13px] text-rose underline"
          onClick={() => {
            clearRecentSearches();
            setRecent([]);
            setActive(-1);
          }}
        >
          clear recent searches
        </button>
      ) : null}
      {live && current && options.length === 0 ? (
        <p className="muted mt-2 text-[15px]">
          No quick matches for “{q}”. Press enter to see all results.
        </p>
      ) : null}
      {loading ? <p className="muted mt-2 text-[14px]">searching…</p> : null}
    </div>
  );
}
