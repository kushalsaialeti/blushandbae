'use client';

/**
 * Form fields for the website content editor. Each field is bound to a path in the block being
 * edited ("hero.primary.href"), reads and writes the shared draft, and shows the error the
 * schema (browser or API) reported for that exact path.
 */
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Field';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import type { FieldErrors } from '@/lib/forms';
import { MediaField } from '../MediaField';

// ---------- the draft ----------

type Path = string;

function keysOf(path: Path): string[] {
  return path === '' ? [] : path.split('.');
}

export function getPath(obj: unknown, path: Path): unknown {
  let cur: unknown = obj;
  for (const k of keysOf(path)) {
    if (typeof cur !== 'object' || cur === null) return undefined;
    cur = (cur as Record<string, unknown>)[k];
  }
  return cur;
}

/** A copy of `obj` with `value` at `path` (arrays stay arrays). */
export function setPath(obj: unknown, path: Path, value: unknown): unknown {
  const [head, ...rest] = keysOf(path);
  if (head === undefined) return value;
  const child = setPath(getPath(obj, head), rest.join('.'), value);
  if (Array.isArray(obj)) {
    const next: unknown[] = [...(obj as unknown[])];
    next[Number(head)] = child;
    return next;
  }
  const base = typeof obj === 'object' && obj !== null ? (obj as Record<string, unknown>) : {};
  return { ...base, [head]: child };
}

/** The DOM id of the field at `path` (used to move focus to the first error). */
export function fieldId(path: Path): string {
  return `content-${path.replace(/[^a-zA-Z0-9]+/g, '-')}`;
}

export interface DraftApi {
  get: (path: Path) => unknown;
  set: (path: Path, value: unknown) => void;
  error: (path: Path) => string | undefined;
  /** The path from the block's root (fields inside a section are scoped to it). */
  full: (path: Path) => Path;
  /** Every path with an error, from the block's root. */
  errorPaths: readonly Path[];
}

const DraftContext = createContext<DraftApi | null>(null);

export function DraftProvider({
  value,
  onChange,
  errors,
  children,
}: {
  value: unknown;
  /** The new draft, and the path of the field that changed. */
  onChange: (next: unknown, path: Path) => void;
  errors: FieldErrors;
  children: ReactNode;
}) {
  const api: DraftApi = {
    get: (path) => getPath(value, path),
    set: (path, v) => {
      onChange(setPath(value, path, v), path);
    },
    error: (path) => errors[path],
    full: (path) => path,
    errorPaths: Object.keys(errors),
  };
  return <DraftContext.Provider value={api}>{children}</DraftContext.Provider>;
}

/** Joins a prefix and a path ("sections.2.props" + "heading" = "sections.2.props.heading"). */
export function joinPath(prefix: Path, path: Path): Path {
  if (!prefix) return path;
  return path ? `${prefix}.${path}` : prefix;
}

/** Fields inside use paths relative to `prefix` (one page section's props). */
export function ScopedDraft({ prefix, children }: { prefix: Path; children: ReactNode }) {
  const parent = useDraft();
  const api: DraftApi = {
    get: (path) => parent.get(joinPath(prefix, path)),
    set: (path, v) => {
      parent.set(joinPath(prefix, path), v);
    },
    error: (path) => parent.error(joinPath(prefix, path)),
    full: (path) => parent.full(joinPath(prefix, path)),
    errorPaths: parent.errorPaths,
  };
  return <DraftContext.Provider value={api}>{children}</DraftContext.Provider>;
}

export function useDraft(): DraftApi {
  const ctx = useContext(DraftContext);
  if (!ctx) throw new Error('useDraft() outside a DraftProvider');
  return ctx;
}

const asString = (v: unknown): string => (typeof v === 'string' ? v : '');
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? (v as unknown[]) : []);

// ---------- layout ----------

/** A titled group of fields; `id` lets the page jump to it. */
export function Group({
  id,
  title,
  intro,
  children,
}: {
  id?: string;
  title: string;
  intro?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={id ? `${id}-title` : undefined}
      className="flex scroll-mt-24 flex-col gap-4 rounded-[20px] border border-line p-5 lg:p-7"
    >
      <div>
        <h2 id={id ? `${id}-title` : undefined} className="m-0 text-[20px] font-normal text-ink">
          {title}
        </h2>
        {intro ? <p className="muted m-0 mt-1 text-[13px]">{intro}</p> : null}
      </div>
      {children}
    </section>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <div className="grid gap-4 md:grid-cols-2">{children}</div>;
}

// ---------- fields ----------

export function TextField({
  path,
  label,
  hint,
  multiline = false,
  rows = 3,
  placeholder,
}: {
  path: Path;
  label: string;
  hint?: ReactNode;
  multiline?: boolean;
  rows?: number;
  placeholder?: string;
}) {
  const d = useDraft();
  const common = {
    id: fieldId(d.full(path)),
    label,
    hint,
    error: d.error(path),
    value: asString(d.get(path)),
    placeholder,
  };
  return multiline ? (
    <Textarea
      {...common}
      rows={rows}
      onChange={(e) => {
        d.set(path, e.target.value);
      }}
    />
  ) : (
    <Input
      {...common}
      onChange={(e) => {
        d.set(path, e.target.value);
      }}
    />
  );
}

/** Plain words + the one script word + optional words after, with a live preview. */
export function HeadingField({ path, label }: { path: Path; label: string }) {
  const d = useDraft();
  const before = asString(d.get(`${path}.before`));
  const script = asString(d.get(`${path}.script`));
  const after = asString(d.get(`${path}.after`));
  return (
    <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
      <legend className="field-label p-0">{label}</legend>
      <div className="grid gap-3 md:grid-cols-3">
        <TextField path={`${path}.before`} label="words before" />
        <TextField path={`${path}.script`} label="script word" hint="shown in the script font" />
        <TextField path={`${path}.after`} label="words after" />
      </div>
      <p className="m-0 rounded-[14px] border border-line bg-paper px-4 py-2 text-[24px] font-light tracking-[0.05em] text-cocoa">
        <span className="sr-only">Preview: </span>
        {before ? `${before} ` : null}
        <span className="script text-[30px]">{script || '…'}</span>
        {after ? ` ${after}` : null}
      </p>
    </fieldset>
  );
}

export function LinkField({ path, label }: { path: Path; label: string }) {
  return (
    <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
      <legend className="field-label p-0">{label}</legend>
      <div className="grid gap-3 md:grid-cols-2">
        <TextField path={`${path}.label`} label="button text" />
        <TextField
          path={`${path}.href`}
          label="goes to"
          hint="a page like /shop/jewellery, or a full https:// link"
        />
      </div>
    </fieldset>
  );
}

/** A link that can be switched off (stored as null). */
export function OptionalLinkField({
  path,
  label,
  fallback,
}: {
  path: Path;
  label: string;
  fallback: { label: string; href: string };
}) {
  const d = useDraft();
  const on = d.get(path) !== null && d.get(path) !== undefined;
  return (
    <div className="flex flex-col gap-3">
      <Switch
        checked={on}
        onCheckedChange={(v) => {
          d.set(path, v ? fallback : null);
        }}
        label={`show ${label}`}
      />
      {on ? <LinkField path={path} label={label} /> : null}
    </div>
  );
}

export function SwitchField({
  path,
  label,
  description,
}: {
  path: Path;
  label: string;
  description?: ReactNode;
}) {
  const d = useDraft();
  return (
    <Switch
      checked={d.get(path) === true}
      onCheckedChange={(v) => {
        d.set(path, v);
      }}
      label={label}
      description={description}
    />
  );
}

export function SelectField({
  path,
  label,
  options,
  nullLabel,
}: {
  path: Path;
  label: string;
  options: readonly { value: string; label: string }[];
  /** Offer "none" (stored as null) with this label. */
  nullLabel?: string;
}) {
  const d = useDraft();
  const raw = d.get(path);
  const NONE = '__none__';
  const all = nullLabel ? [{ value: NONE, label: nullLabel }, ...options] : options;
  const current = typeof raw === 'string' ? raw : NONE;
  // A value that no longer exists (a deleted collection) still shows, so it can be changed.
  const shown =
    typeof raw === 'string' && !options.some((o) => o.value === raw)
      ? [...all, { value: raw, label: `${raw} (not found)` }]
      : all;
  const error = d.error(path);
  return (
    <div id={fieldId(d.full(path))} tabIndex={-1}>
      <Select<string>
        label={label}
        value={current}
        options={shown}
        onValueChange={(v) => {
          d.set(path, v === NONE ? null : v);
        }}
        {...(error ? { error } : {})}
      />
      {error ? (
        <span className="field-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

/** One image (upload or a Cloudinary link). Empty is stored as null unless `required`. */
export function ImageField({
  path,
  label,
  required = false,
}: {
  path: Path;
  label: string;
  required?: boolean;
}) {
  const d = useDraft();
  const v = d.get(path);
  const error = d.error(path);
  return (
    <div id={fieldId(d.full(path))} tabIndex={-1} className="flex flex-col gap-1">
      <MediaField
        label={label}
        folder="content"
        max={1}
        value={typeof v === 'string' && v ? [v] : []}
        onChange={(urls) => {
          d.set(path, urls[0] ?? (required ? '' : null));
        }}
      />
      {error ? (
        <span className="field-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

/** Paragraphs as one text box: a blank line starts a new paragraph. */
export function ParagraphsField({
  path,
  label,
  hint,
  rows = 8,
}: {
  path: Path;
  label: string;
  hint?: ReactNode;
  rows?: number;
}) {
  const d = useDraft();
  const value = asArray(d.get(path)).map(asString);
  const joined = value.join('\n\n');
  const [text, setText] = useState(joined);
  const [synced, setSynced] = useState(joined);
  if (synced !== joined) {
    // Changed from outside (restore, reset): show it.
    setSynced(joined);
    setText(joined);
  }
  return (
    <Textarea
      id={fieldId(d.full(path))}
      label={label}
      rows={rows}
      hint={hint ?? 'Leave an empty line between paragraphs.'}
      error={d.error(path) ?? firstChildError(d, path, value.length)}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const paras = e.target.value
          .split(/\n\s*\n/)
          .map((p) => p.trim())
          .filter(Boolean);
        const next = paras.join('\n\n');
        setSynced(next);
        d.set(path, paras);
      }}
    />
  );
}

function firstChildError(d: DraftApi, path: Path, count: number): string | undefined {
  for (let i = 0; i < count; i++) {
    const e = d.error(`${path}.${String(i)}`);
    if (e) return `Paragraph ${String(i + 1)}: ${e}`;
  }
  return undefined;
}

/**
 * A repeatable list: add, remove and reorder items. `render` draws one item's fields at its
 * path ("tiles.2").
 */
export function ListField({
  path,
  label,
  itemLabel,
  newItem,
  max,
  min = 0,
  render,
  hint,
}: {
  path: Path;
  label: string;
  itemLabel: (index: number, item: unknown) => string;
  newItem: () => unknown;
  max: number;
  min?: number;
  render: (itemPath: Path, index: number) => ReactNode;
  hint?: ReactNode;
}) {
  const d = useDraft();
  const items = asArray(d.get(path));
  const move = (i: number, dir: -1 | 1) => {
    const next = [...items];
    const a = next[i];
    const b = next[i + dir];
    if (a === undefined || b === undefined) return;
    next[i] = b;
    next[i + dir] = a;
    d.set(path, next);
  };
  const error = d.error(path);
  return (
    <fieldset
      id={fieldId(d.full(path))}
      tabIndex={-1}
      className="m-0 flex flex-col gap-3 border-0 p-0"
    >
      <legend className="field-label p-0">{label}</legend>
      {hint ? <p className="muted m-0 text-[13px]">{hint}</p> : null}
      {error ? (
        <span className="field-error" role="alert">
          {error}
        </span>
      ) : null}
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {items.map((item, i) => {
          const name = itemLabel(i, item);
          return (
            <li key={i} className="rounded-[16px] bg-blush/60 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[14px] font-medium">{name}</span>
                <span className="flex gap-1">
                  <button
                    type="button"
                    className="ico size-11"
                    aria-label={`Move ${name} up`}
                    disabled={i === 0}
                    onClick={() => {
                      move(i, -1);
                    }}
                  >
                    <ArrowUp aria-hidden size={16} strokeWidth={1.6} />
                  </button>
                  <button
                    type="button"
                    className="ico size-11"
                    aria-label={`Move ${name} down`}
                    disabled={i === items.length - 1}
                    onClick={() => {
                      move(i, 1);
                    }}
                  >
                    <ArrowDown aria-hidden size={16} strokeWidth={1.6} />
                  </button>
                  <button
                    type="button"
                    className="ico size-11"
                    aria-label={`Remove ${name}`}
                    disabled={items.length <= min}
                    onClick={() => {
                      d.set(
                        path,
                        items.filter((_, k) => k !== i),
                      );
                    }}
                  >
                    <Trash2 aria-hidden size={16} strokeWidth={1.6} />
                  </button>
                </span>
              </div>
              <div className="flex flex-col gap-3">{render(`${path}.${String(i)}`, i)}</div>
            </li>
          );
        })}
      </ol>
      <Button
        variant="line"
        size="sm"
        className="w-fit"
        disabled={items.length >= max}
        onClick={() => {
          d.set(path, [...items, newItem()]);
        }}
      >
        <Plus aria-hidden size={16} strokeWidth={1.6} /> add {label.replace(/s$/, '')}
      </Button>
    </fieldset>
  );
}

/** A list of short texts (trust line items, trending searches). */
export function StringListField({
  path,
  label,
  itemName,
  max,
  hint,
}: {
  path: Path;
  label: string;
  itemName: string;
  max: number;
  hint?: ReactNode;
}) {
  return (
    <ListField
      path={path}
      label={label}
      hint={hint}
      max={max}
      itemLabel={(i) => `${itemName} ${String(i + 1)}`}
      newItem={() => ''}
      render={(p, i) => <TextField path={p} label={`${itemName} ${String(i + 1)}`} />}
    />
  );
}

/** A whole number between `min` and `max`. */
export function NumberField({
  path,
  label,
  min,
  max,
  hint,
}: {
  path: Path;
  label: string;
  min: number;
  max: number;
  hint?: ReactNode;
}) {
  const d = useDraft();
  const v = d.get(path);
  return (
    <Input
      id={fieldId(d.full(path))}
      label={label}
      hint={hint}
      type="number"
      min={min}
      max={max}
      inputMode="numeric"
      value={typeof v === 'number' ? String(v) : ''}
      error={d.error(path)}
      onChange={(e) => {
        const n = Number(e.target.value);
        if (e.target.value !== '' && Number.isInteger(n)) d.set(path, n);
      }}
    />
  );
}

/** One video (upload or a Cloudinary video link), stored as null when empty. */
export function VideoField({ path, label }: { path: Path; label: string }) {
  const d = useDraft();
  const v = d.get(path);
  const error = d.error(path);
  return (
    <div id={fieldId(d.full(path))} tabIndex={-1} className="flex flex-col gap-1">
      <MediaField
        label={label}
        folder="content"
        kind="video"
        max={1}
        value={typeof v === 'string' && v ? [v] : []}
        onChange={(urls) => {
          d.set(path, urls[0] ?? null);
        }}
      />
      {error ? (
        <span className="field-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

const IST_MS = 330 * 60 * 1000;

/** A date and time in India time, stored as an ISO time with +05:30 (empty = null). */
export function DateTimeField({
  path,
  label,
  hint,
}: {
  path: Path;
  label: string;
  hint?: ReactNode;
}) {
  const d = useDraft();
  const v = d.get(path);
  const t = typeof v === 'string' ? Date.parse(v) : NaN;
  const shown = Number.isNaN(t) ? '' : new Date(t + IST_MS).toISOString().slice(0, 16);
  return (
    <Input
      id={fieldId(d.full(path))}
      label={label}
      hint={hint}
      type="datetime-local"
      value={shown}
      error={d.error(path)}
      onChange={(e) => {
        const text = e.target.value;
        d.set(path, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text) ? `${text}:00+05:30` : null);
      }}
    />
  );
}
