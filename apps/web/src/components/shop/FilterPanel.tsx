import { formatINR } from '@bb/shared';
import { Check, X } from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/lib/cn';
import {
  PRICE_BANDS,
  TONES,
  shopHref,
  toggleStyle,
  withFilters,
  type ShopFilters,
} from '@/lib/shop';

export interface FilterPanelProps {
  basePath: string;
  filters: ShopFilters;
  /** Style tags to offer, with product counts. */
  styles: { tag: string; count: number }[];
  /** Tone tags that have products here. */
  tones: string[];
  /** Extra URL params to keep (e.g. q on the search page). */
  keep?: Record<string, string>;
}

/**
 * Filters as plain links (work without JavaScript, shareable): active filter pills, price bands,
 * tone swatches, style checkboxes with counts, and in-stock only.
 */
export function FilterPanel({ basePath, filters: f, styles, tones, keep = {} }: FilterPanelProps) {
  const href = (next: ShopFilters) => shopHref(basePath, next, keep);
  const active: { label: string; href: string }[] = [
    ...f.styles.map((s) => ({ label: s, href: href(toggleStyle(f, s)) })),
    ...(f.tone ? [{ label: f.tone, href: href(withFilters(f, { tone: null })) }] : []),
    ...(f.max
      ? [{ label: `under ${formatINR(f.max)}`, href: href(withFilters(f, { max: null })) }]
      : []),
    ...(f.inStock ? [{ label: 'in stock', href: href(withFilters(f, { inStock: false })) }] : []),
  ];
  const cleared = withFilters(f, { styles: [], tone: null, max: null, inStock: false });

  return (
    <div className="text-[15px]">
      <div className="flex items-center justify-between">
        <h2 className="m-0 text-[17px] font-medium tracking-[0.04em]">filters</h2>
        {active.length ? (
          <Link
            href={href(cleared)}
            scroll={false}
            className="flex min-h-11 items-center text-[14px] text-rose underline"
          >
            clear all
          </Link>
        ) : null}
      </div>
      {active.length ? (
        <ul
          className="m-0 mt-3.5 mb-1.5 flex list-none flex-wrap gap-2 p-0"
          aria-label="Active filters"
        >
          {active.map((a) => (
            <li key={a.label}>
              <Link
                href={a.href}
                scroll={false}
                className="rise inline-flex min-h-8 items-center gap-1.5 rounded-pill bg-blush px-3 py-1.5 text-[13px]"
                aria-label={`Remove filter ${a.label}`}
              >
                {a.label} <X aria-hidden size={13} strokeWidth={1.8} />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      <fieldset className="m-0 mt-3 border-0 border-t border-line p-0 pt-[18px] pb-[18px]">
        <legend className="float-left mb-3 w-full font-medium">price</legend>
        <div className="clear-both flex flex-wrap gap-1.5">
          {PRICE_BANDS.map((band) => {
            const on = f.max === band;
            return (
              <Link
                key={band}
                href={href(withFilters(f, { max: on ? null : band }))}
                scroll={false}
                aria-current={on ? 'true' : undefined}
                className={cn('chip h-[34px] text-[13px]', on && 'on')}
              >
                under {formatINR(band)}
              </Link>
            );
          })}
        </div>
      </fieldset>

      {tones.length ? (
        <fieldset className="m-0 border-0 border-t border-line p-0 py-[18px]">
          <legend className="float-left mb-3.5 w-full font-medium">tone</legend>
          <div className="clear-both flex flex-wrap gap-3">
            {TONES.filter((t) => tones.includes(t.tag)).map((t) => {
              const on = f.tone === t.tag;
              return (
                <Link
                  key={t.tag}
                  href={href(withFilters(f, { tone: on ? null : t.tag }))}
                  scroll={false}
                  aria-current={on ? 'true' : undefined}
                  aria-label={`${t.tag}${on ? ', selected' : ''}`}
                  className="flex min-w-11 flex-col items-center gap-1 text-[11px] text-cocoa-700"
                >
                  <span
                    aria-hidden
                    className="block size-[34px] rounded-full transition-shadow duration-200"
                    style={{
                      background: t.hex,
                      boxShadow: on
                        ? '0 0 0 2px var(--color-paper), 0 0 0 4px var(--color-ink)'
                        : 'inset 0 0 0 1px rgba(74,46,36,.2)',
                    }}
                  />
                  {t.tag}
                </Link>
              );
            })}
          </div>
        </fieldset>
      ) : null}

      {styles.length ? (
        <fieldset className="m-0 border-0 border-t border-line p-0 py-[18px]">
          <legend className="float-left mb-3 w-full font-medium">style</legend>
          <ul className="clear-both m-0 flex list-none flex-col gap-1 p-0">
            {styles.map((s) => {
              const on = f.styles.includes(s.tag);
              return (
                <li key={s.tag}>
                  <Link
                    href={href(toggleStyle(f, s.tag))}
                    scroll={false}
                    aria-current={on ? 'true' : undefined}
                    className="flex min-h-11 items-center gap-2.5"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        'flex size-[18px] items-center justify-center rounded-[5px] border-[1.5px] border-ink',
                        on && 'bg-ink',
                      )}
                    >
                      {on ? <Check size={13} strokeWidth={2.4} className="text-paper" /> : null}
                    </span>
                    <span className="flex-1">{s.tag}</span>
                    <span className="muted text-[12px]">
                      {s.count}
                      <span className="sr-only"> {s.count === 1 ? 'piece' : 'pieces'}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </fieldset>
      ) : null}

      <div className="border-t border-line py-[18px]">
        <Link
          href={href(withFilters(f, { inStock: !f.inStock }))}
          scroll={false}
          aria-current={f.inStock ? 'true' : undefined}
          className="flex min-h-11 items-center gap-2.5"
        >
          <span
            aria-hidden
            className={cn(
              'flex size-[18px] items-center justify-center rounded-[5px] border-[1.5px] border-ink',
              f.inStock && 'bg-ink',
            )}
          >
            {f.inStock ? <Check size={13} strokeWidth={2.4} className="text-paper" /> : null}
          </span>
          in stock only
        </Link>
      </div>
    </div>
  );
}
