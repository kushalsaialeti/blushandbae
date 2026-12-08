/**
 * Undo and redo for a content draft. Quick edits to the same field in a row (typing) become
 * one step; anything else is a step of its own. The history keeps the last HISTORY_LIMIT steps.
 */
export const HISTORY_LIMIT = 100;
/** Edits to the same field closer together than this join the step before. */
export const COALESCE_MS = 800;

export interface DraftHistory<T> {
  past: T[];
  present: T;
  future: T[];
  /** When the last edit was recorded (0 = start a new step next time). */
  at: number;
  /** The text field the last edit changed (null: not typing). */
  field: string | null;
}

export function startHistory<T>(value: T): DraftHistory<T> {
  return { past: [], present: value, future: [], at: 0, field: null };
}

export function record<T>(
  h: DraftHistory<T>,
  next: T,
  now: number,
  field: string | null,
): DraftHistory<T> {
  if (Object.is(next, h.present)) return h;
  if (
    field !== null &&
    field === h.field &&
    h.at !== 0 &&
    now - h.at < COALESCE_MS &&
    h.past.length > 0
  ) {
    return { past: h.past, present: next, future: [], at: now, field };
  }
  const past = [...h.past, h.present].slice(-HISTORY_LIMIT);
  return { past, present: next, future: [], at: now, field };
}

/** A change that is its own step (buttons such as "use the launch text"). */
export function recordStep<T>(h: DraftHistory<T>, next: T): DraftHistory<T> {
  return record(h, next, 0, null);
}

export function undo<T>(h: DraftHistory<T>): DraftHistory<T> {
  const prev = h.past[h.past.length - 1];
  if (h.past.length === 0) return h;
  return {
    past: h.past.slice(0, -1),
    present: prev as T,
    future: [h.present, ...h.future],
    at: 0,
    field: null,
  };
}

export function redo<T>(h: DraftHistory<T>): DraftHistory<T> {
  if (h.future.length === 0) return h;
  const [next, ...rest] = h.future;
  return { past: [...h.past, h.present], present: next as T, future: rest, at: 0, field: null };
}
