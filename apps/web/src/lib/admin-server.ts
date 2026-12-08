/**
 * The signed-in admin, checked with the API on every call (Server Components and server actions
 * only). Used by the draft preview, which must never show drafts to anyone else.
 */
import type {
  AdminCollection,
  AdminContentBlocks,
  AdminMe,
  ContentKey,
  Permission,
} from '@bb/shared';
import { cookies } from 'next/headers';

const API_URL = process.env.API_URL ?? 'http://localhost:4000';
const ADMIN_COOKIE = 'bb_admin_at';

async function adminCookie(): Promise<string | null> {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  return token ? `${ADMIN_COOKIE}=${token}` : null;
}

/** GET /api{path} as the signed-in admin: never cached. null on any failure. */
async function adminGet<T>(path: string): Promise<T | null> {
  const cookie = await adminCookie();
  if (!cookie) return null;
  const res = await fetch(`${API_URL}/api${path}`, {
    headers: { cookie, accept: 'application/json' },
    cache: 'no-store',
  }).catch(() => null);
  if (!res?.ok) return null;
  return (await res.json().catch(() => null)) as T | null;
}

/** The admin, if signed in and holding `permission`. */
export async function adminWith(permission: Permission): Promise<AdminMe | null> {
  const r = await adminGet<{ admin: AdminMe }>('/admin/auth/me');
  return r?.admin.permissions.includes(permission) ? r.admin : null;
}

/** Every content block with its draft (needs the content permission). */
export function adminContentBlocks(): Promise<{ blocks: AdminContentBlocks } | null> {
  return adminGet<{ blocks: AdminContentBlocks }>('/admin/content');
}

/** One published revision of a block, from the history (needs the content permission). */
export function adminContentRevision(
  key: ContentKey,
  revision: number,
): Promise<{ data: unknown } | null> {
  return adminGet<{ data: unknown }>(`/admin/content/${key}/revisions/${String(revision)}`);
}

/** Admin collections, with their saved landing sections (needs the products permission). */
export function adminCollections(): Promise<{ collections: AdminCollection[] } | null> {
  return adminGet<{ collections: AdminCollection[] }>('/admin/collections');
}
