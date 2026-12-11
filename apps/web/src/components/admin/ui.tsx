'use client';

/** Small building blocks shared by the admin pages. */
import { formatINR, type Paise } from '@bb/shared';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { Skeleton } from '@/components/ui/Skeleton';
import { api, ClientApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { focusField, type ErrorItem } from '@/lib/product-errors';

export function AdminPage({
  title,
  intro,
  actions,
  children,
}: {
  title: string;
  intro?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="m-0 text-[30px] font-light tracking-[0.04em] text-cocoa lg:text-[36px]">
            {title}
          </h1>
          {intro ? <p className="muted m-0 mt-1 text-[14px]">{intro}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
      {children}
    </div>
  );
}

/** GET + reload, with loading and error states. */
export function useAdminData<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return;
    let live = true;
    api
      .get<T>(path)
      .then((d) => {
        if (live) {
          setData(d);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (live) setError(err instanceof ClientApiError ? err.message : 'Couldn’t load this.');
      });
    return () => {
      live = false;
    };
  }, [path, tick]);
  const reload = useCallback(() => {
    setTick((n) => n + 1);
  }, []);
  return { data, setData, error, reload };
}

export function Loading() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3">
      <p className="sr-only" role="status">
        Loading
      </p>
      <Skeleton className="h-12 w-full rounded-[14px]" />
      <Skeleton className="h-12 w-full rounded-[14px]" />
      <Skeleton className="h-12 w-full rounded-[14px]" />
    </div>
  );
}

export function ErrorNote({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="m-0 rounded-[14px] bg-blush px-4 py-3 text-[14px] text-rose">
      {message}
    </p>
  ) : null;
}

/**
 * "Please fix these" with every problem listed and a link that jumps to its field. Focused after a
 * failed save (pass a changing `attempt`), so it's read out and scrolled into view.
 */
export function ErrorSummary({
  items,
  message,
  attempt,
}: {
  items: readonly ErrorItem[];
  message: string | null;
  attempt: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const show = items.length > 0 || message !== null;
  useEffect(() => {
    if (attempt > 0 && ref.current) {
      ref.current.scrollIntoView({ block: 'nearest' });
      ref.current.focus({ preventScroll: true });
    }
  }, [attempt]);
  if (!show) return null;
  return (
    <div
      ref={ref}
      role="alert"
      tabIndex={-1}
      className="flex flex-col gap-2 rounded-[14px] bg-blush px-4 py-3 text-[14px] text-rose"
    >
      {items.length > 0 ? (
        <>
          <p className="m-0 font-medium">
            Not saved yet. Please fix{' '}
            {items.length === 1 ? 'this field' : `these ${String(items.length)} fields`}:
          </p>
          <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
            {items.map((item) => (
              <li key={item.key}>
                {item.target ? (
                  <a
                    href={`#${item.target}`}
                    className="inline-flex min-h-6 items-center font-medium text-rose underline underline-offset-2"
                    onClick={(e) => {
                      e.preventDefault();
                      if (item.target) focusField(item.target);
                    }}
                  >
                    {item.label}
                  </a>
                ) : (
                  <span className="font-medium">{item.label}</span>
                )}
                : {item.message}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {message !== null ? <p className="m-0">{message}</p> : null}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="muted m-0 rounded-[16px] border border-dashed border-line p-6 text-center">
      {children}
    </p>
  );
}

/**
 * A plain, readable table that scrolls sideways on small screens. `relative` keeps visually
 * hidden labels (absolutely positioned) inside the scroll box, so they can't widen the page.
 */
export function Table({
  label,
  head,
  children,
}: {
  label: string;
  head: ReactNode[];
  children: ReactNode;
}) {
  return (
    <div className="relative overflow-x-auto rounded-[18px] border border-line">
      <table className="w-full border-collapse text-left text-[14px]" aria-label={label}>
        <thead className="bg-blush text-[12px] tracking-[0.08em] text-cocoa-700 uppercase">
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col" className="px-4 py-3 font-medium whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function Td({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <td className={cn('border-t border-line px-4 py-3 align-middle', className)}>{children}</td>
  );
}

export function Pager({
  page,
  limit,
  total,
  onPage,
}: {
  page: number;
  limit: number;
  total: number;
  onPage: (p: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / limit));
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pages" className="flex items-center gap-3 text-[14px]">
      <Button
        variant="line"
        size="sm"
        disabled={page <= 1}
        onClick={() => {
          onPage(page - 1);
        }}
      >
        previous
      </Button>
      <span aria-live="polite">
        page {page} of {pages}
      </span>
      <Button
        variant="line"
        size="sm"
        disabled={page >= pages}
        onClick={() => {
          onPage(page + 1);
        }}
      >
        next
      </Button>
    </nav>
  );
}

/** "₹1,234.50" text ↔ paise. Empty is null. */
export function paiseFromText(text: string): Paise | null {
  const clean = text.replace(/[₹,\s]/g, '');
  if (!clean) return null;
  const n = Number(clean);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}
export function textFromPaise(p: Paise | null | undefined): string {
  return p === null || p === undefined ? '' : String(p / 100);
}

/** An amount in rupees, stored as paise. */
export function RupeeInput({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  allowEmpty = false,
  hideLabel = false,
}: {
  hideLabel?: boolean;
  id: string;
  label: string;
  value: Paise | null;
  onChange: (p: Paise | null) => void;
  error?: string | undefined;
  hint?: ReactNode;
  allowEmpty?: boolean;
}) {
  const [text, setText] = useState(textFromPaise(value));
  const [synced, setSynced] = useState(value);
  if (synced !== value) {
    // Parent changed the value (e.g. a reset): show it.
    setSynced(value);
    setText(textFromPaise(value));
  }
  return (
    <Input
      id={id}
      label={`${label} (₹)`}
      hideLabel={hideLabel}
      inputMode="decimal"
      value={text}
      error={error}
      hint={
        hint ??
        (value !== null ? formatINR(value) : allowEmpty ? 'leave empty for none' : undefined)
      }
      onChange={(e) => {
        setText(e.target.value);
        const p = paiseFromText(e.target.value);
        if (p !== null || allowEmpty) {
          setSynced(p);
          onChange(p);
        }
      }}
    />
  );
}

export function StatusPill({
  tone,
  children,
}: {
  tone: 'good' | 'bad' | 'plain';
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        'badge whitespace-nowrap',
        tone === 'good'
          ? 'bg-blush text-sage'
          : tone === 'bad'
            ? 'bg-blush text-rose'
            : 'bg-blush text-ink',
      )}
    >
      {children}
    </span>
  );
}
