/**
 * A copy of unsaved edits in this browser, so a closed tab or a crash doesn't lose them. It
 * belongs to the draft revision it started from: once someone saves a newer draft, it's dropped.
 */
import type { ContentKey } from '@bb/shared';

export interface ContentBackup {
  draftRev: number;
  /** When it was written (ms). */
  at: number;
  draft: unknown;
}

export const backupKey = (key: ContentKey) => `bb-content-draft:${key}`;

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** The backup for this block, if it was made from `draftRev`. */
export function readBackup(key: ContentKey, draftRev: number): ContentBackup | null {
  const raw = storage()?.getItem(backupKey(key));
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<ContentBackup>;
    if (typeof v.draftRev !== 'number' || typeof v.at !== 'number' || !('draft' in v)) return null;
    if (v.draftRev !== draftRev) {
      clearBackup(key);
      return null;
    }
    return { draftRev: v.draftRev, at: v.at, draft: v.draft };
  } catch {
    clearBackup(key);
    return null;
  }
}

export function writeBackup(key: ContentKey, backup: ContentBackup): void {
  try {
    storage()?.setItem(backupKey(key), JSON.stringify(backup));
  } catch {
    // Storage full or blocked: the editor still works, just without the copy.
  }
}

export function clearBackup(key: ContentKey): void {
  try {
    storage()?.removeItem(backupKey(key));
  } catch {
    // Nothing to do.
  }
}
