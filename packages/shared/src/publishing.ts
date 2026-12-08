/**
 * Content studio publishing workflows (Phase 7): review requests, scheduled publishes, the
 * storefront refresh after a publish, the field-by-field diff between two versions of a block and
 * the checklist shown before publishing. Shared so the API and the admin agree on every rule.
 */
import { z } from 'zod';
import type { ContentKey } from './content';
import { text } from './content-fields';
import { SECTION_INFO, type SectionType } from './sections';

// ---------- review (maker-checker) ----------

/**
 * Someone without the publish permission asks for a review; someone with it publishes (that is
 * the approval) or sends it back with a note. Owner decision 2026-12-07 (§13.3).
 */
export const REVIEW_STATES = ['in_review', 'changes_requested'] as const;
export type ReviewState = (typeof REVIEW_STATES)[number];

export interface ContentReview {
  state: ReviewState;
  at: string;
  by: string | null;
  note: string;
}

/** POST /admin/content/:key/submit */
export const contentSubmitSchema = z.object({
  draftRev: z.number().int().min(1),
  note: text(500).default(''),
});

/** POST /admin/content/:key/request-changes: the note says what to change. */
export const contentRequestChangesSchema = z.object({
  draftRev: z.number().int().min(1),
  note: z
    .string()
    .trim()
    .min(1, { message: 'Say what needs changing.' })
    .max(500, { message: 'Keep it under 500 characters.' }),
});

// ---------- scheduled publishing ----------

export const SCHEDULE_STATUSES = ['pending', 'done', 'failed', 'cancelled'] as const;
export type ScheduleStatus = (typeof SCHEDULE_STATUSES)[number];

/** A schedule failing this many times in a row (database trouble) stops retrying. */
export const SCHEDULE_MAX_ATTEMPTS = 5;
/** At most this many waiting publishes per block. */
export const SCHEDULE_MAX_PENDING = 10;
/** A publish can be scheduled from this long ahead (shorter: just publish). */
export const SCHEDULE_MIN_LEAD_MS = 60_000;
/** …and at most this far ahead. */
export const SCHEDULE_MAX_LEAD_MS = 366 * 24 * 60 * 60_000;

export interface ContentSchedule {
  id: string;
  runAt: string;
  status: ScheduleStatus;
  summary: string;
  createdBy: string | null;
  createdAt: string;
  attempts: number;
  /** Why it failed, or why it went through without changing the shop (already showing it). */
  note: string | null;
  /** The revision it made (done only; null when the shop already showed it). */
  revision: number | null;
  finishedAt: string | null;
}

/**
 * POST /admin/content/:key/schedule. The draft as it is now (its draftRev) is what goes live
 * at `runAt`: later edits to the draft don't change it.
 */
export const contentScheduleSchema = z.object({
  draftRev: z.number().int().min(1),
  runAt: z.iso.datetime({ offset: true, message: 'Pick a date and time.' }),
  summary: text(200).default(''),
  idempotencyKey: z.uuid({ message: 'Invalid request id.' }),
});

// ---------- storefront refresh ----------

/**
 * After a publish the API asks the storefront to drop its cached copy. `pending` while it's
 * asking (or waiting to retry), `failed` when the storefront couldn't be reached: the shop then
 * catches up within its cache time (60 s) or on "retry".
 */
export const REFRESH_STATES = ['pending', 'done', 'failed'] as const;
export type RefreshState = (typeof REFRESH_STATES)[number];

export interface StorefrontRefreshStatus {
  state: RefreshState;
  at: string;
  error: string | null;
}

/** The storefront's content cache lives this long, so a failed refresh still ends by then. */
export const CONTENT_STOREFRONT_CACHE_S = 60;

// ---------- diff ----------

export interface ContentChange {
  /** Where, for people: "sections › hero banner › heading › text". */
  label: string;
  /** The raw path ("sections.0.props.heading.text"), stable for keys and tests. */
  path: string;
  kind: 'added' | 'removed' | 'changed';
  before: string | null;
  after: string | null;
}

const MAX_SHOWN = 160;
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** A value as one short line ("—" for empty). */
export function showValue(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'string') return v.length > MAX_SHOWN ? `${v.slice(0, MAX_SHOWN - 1)}…` : v;
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (typeof v === 'number' || typeof v === 'bigint') return String(v);
  const json = JSON.stringify(v);
  return json.length > MAX_SHOWN ? `${json.slice(0, MAX_SHOWN - 1)}…` : json;
}

const words = (k: string) =>
  k
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase();

/** "hero banner", for an item carrying a section type; otherwise its position ("2nd"). */
function itemLabel(item: unknown, index: number): string {
  if (isRecord(item) && typeof item.type === 'string' && item.type in SECTION_INFO) {
    return SECTION_INFO[item.type as SectionType].label;
  }
  if (isRecord(item)) {
    for (const k of ['label', 'title', 'name', 'question', 'text']) {
      const v = item[k];
      if (typeof v === 'string' && v.trim()) return `“${showValue(v.trim()).slice(0, 40)}”`;
    }
  }
  return `#${String(index + 1)}`;
}

/** Items matched by their `id` when every item has one (sections), else by position. */
function keyedItems(list: unknown[]): Map<string, { item: unknown; index: number }> | null {
  const map = new Map<string, { item: unknown; index: number }>();
  for (const [index, item] of list.entries()) {
    if (!isRecord(item) || typeof item.id !== 'string' || map.has(item.id)) return null;
    map.set(item.id, { item, index });
  }
  return map;
}

function walk(
  before: unknown,
  after: unknown,
  path: string[],
  label: string[],
  out: ContentChange[],
): void {
  if (JSON.stringify(before) === JSON.stringify(after)) return;
  const at = (kind: ContentChange['kind']) => {
    out.push({
      path: path.join('.'),
      label: label.join(' › ') || 'everything',
      kind,
      before: before === undefined ? null : showValue(before),
      after: after === undefined ? null : showValue(after),
    });
  };
  if (before === undefined || after === undefined) {
    at(before === undefined ? 'added' : 'removed');
    return;
  }

  if (Array.isArray(before) && Array.isArray(after)) {
    const a = keyedItems(before);
    const b = keyedItems(after);
    if (a && b) {
      for (const [id, { item, index }] of a) {
        const next = b.get(id);
        const name = itemLabel(next?.item ?? item, next?.index ?? index);
        walk(item, next?.item, [...path, id], [...label, name], out);
      }
      for (const [id, { item, index }] of b) {
        if (!a.has(id))
          walk(undefined, item, [...path, id], [...label, itemLabel(item, index)], out);
      }
      const order = (m: Map<string, unknown>) => [...m.keys()].filter((k) => a.has(k) && b.has(k));
      if (order(a).join() !== order(b).join()) {
        out.push({
          path: [...path, '#order'].join('.'),
          label: [...label, 'order'].join(' › '),
          kind: 'changed',
          before: [...a.values()].map((v) => itemLabel(v.item, v.index)).join(', '),
          after: [...b.values()].map((v) => itemLabel(v.item, v.index)).join(', '),
        });
      }
      return;
    }
    const n = Math.max(before.length, after.length);
    for (let i = 0; i < n; i++) {
      const name = itemLabel(after[i] ?? before[i], i);
      walk(before[i], after[i], [...path, String(i)], [...label, name], out);
    }
    return;
  }
  if (isRecord(before) && isRecord(after)) {
    for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
      // A section's id and its props wrapper say nothing to people.
      const name = k === 'props' ? null : words(k);
      walk(before[k], after[k], [...path, k], name ? [...label, name] : label, out);
    }
    return;
  }
  at('changed');
}

/** Every field that differs between two versions of a block, in reading order. */
export function contentDiff(before: unknown, after: unknown): ContentChange[] {
  const out: ContentChange[] = [];
  walk(before, after, [], [], out);
  return out;
}

// ---------- preflight checklist ----------

export interface PreflightCheck {
  id: string;
  /** error: publishing is refused; warning: worth a look; info: good to know. */
  level: 'error' | 'warning' | 'info';
  ok: boolean;
  label: string;
  detail?: string;
}

export interface ContentPreflight {
  key: ContentKey;
  draftRev: number;
  /** Nothing at error level failed. */
  ready: boolean;
  checks: PreflightCheck[];
  changes: ContentChange[];
}

/** Countdown sections whose end time has passed (they don't show), by label. */
export function endedCountdowns(draft: unknown, now: Date): string[] {
  if (!isRecord(draft) || !Array.isArray(draft.sections)) return [];
  return draft.sections.flatMap((s, i) => {
    if (!isRecord(s) || s.type !== 'countdown' || s.visible === false) return [];
    const props = s.props;
    const ends =
      isRecord(props) && typeof props.endsAt === 'string' ? Date.parse(props.endsAt) : NaN;
    return Number.isFinite(ends) && ends <= now.getTime() ? [`countdown (#${String(i + 1)})`] : [];
  });
}
