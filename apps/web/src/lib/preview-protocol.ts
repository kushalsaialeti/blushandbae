/**
 * Messages between the page builder and its preview frame (same origin only; both sides check
 * the origin and the sender window). The builder sends the unsaved draft and the section it has
 * open; the frame reports when it's ready and which section was clicked.
 */
export type PreviewTarget = { kind: 'home' } | { kind: 'collection'; slug: string };

export type ToPreview =
  | { source: 'bb-admin'; type: 'draft'; data: unknown }
  | { source: 'bb-admin'; type: 'focus'; id: string | null };

export type FromPreview =
  | { source: 'bb-preview'; type: 'ready' }
  | { source: 'bb-preview'; type: 'select'; id: string }
  | { source: 'bb-preview'; type: 'signed-out' };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

export function readToPreview(v: unknown): ToPreview | null {
  if (!isRecord(v) || v.source !== 'bb-admin') return null;
  if (v.type === 'draft') return { source: 'bb-admin', type: 'draft', data: v.data };
  if (v.type === 'focus' && (typeof v.id === 'string' || v.id === null)) {
    return { source: 'bb-admin', type: 'focus', id: v.id };
  }
  return null;
}

export function readFromPreview(v: unknown): FromPreview | null {
  if (!isRecord(v) || v.source !== 'bb-preview') return null;
  if (v.type === 'ready' || v.type === 'signed-out') return { source: 'bb-preview', type: v.type };
  if (v.type === 'select' && typeof v.id === 'string') {
    return { source: 'bb-preview', type: 'select', id: v.id };
  }
  return null;
}

/** Where the preview of a page lives. */
export function previewPath(target: PreviewTarget): string {
  return target.kind === 'home'
    ? '/api/admin/preview/home'
    : `/api/admin/preview/collection?slug=${encodeURIComponent(target.slug)}`;
}
