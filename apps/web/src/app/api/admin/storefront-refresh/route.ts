/**
 * POST /api/admin/storefront-refresh { areas: [...], tags?: [...] }: clears the storefront's cached pages for
 * those areas right after an admin save. Served by Next.js itself (filesystem routes run before
 * the /api proxy), and only for a signed-in admin: the admin cookie is checked with the API.
 */
import { revalidateTag } from 'next/cache';
import { type NextRequest, NextResponse } from 'next/server';
import { CATALOG_TAG, CONTENT_TAG, SETTINGS_TAG } from '@/lib/server';
import { REFRESH_AREAS, refreshTagsOf, type RefreshArea } from '@/lib/storefront-refresh';

const API_URL = process.env.API_URL ?? 'http://localhost:4000';
const TAGS: Record<RefreshArea, string> = {
  content: CONTENT_TAG,
  settings: SETTINGS_TAG,
  catalog: CATALOG_TAG,
};

function areasOf(body: unknown): RefreshArea[] {
  if (typeof body !== 'object' || body === null || !('areas' in body)) return [];
  const { areas } = body;
  if (!Array.isArray(areas)) return [];
  return REFRESH_AREAS.filter((a) => areas.includes(a));
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  // Same CSRF rule as every other write.
  if (req.headers.get('x-bb-client') !== 'web') {
    return NextResponse.json(
      { error: { code: 'csrf', message: 'Missing header.' } },
      { status: 403 },
    );
  }
  const token = req.cookies.get('bb_admin_at')?.value;
  if (!token) {
    return NextResponse.json(
      { error: { code: 'unauthorized', message: 'Sign in.' } },
      { status: 401 },
    );
  }
  const me = await fetch(`${API_URL}/api/admin/auth/me`, {
    headers: { cookie: `bb_admin_at=${token}`, accept: 'application/json' },
    cache: 'no-store',
  }).catch(() => null);
  if (!me?.ok) {
    return NextResponse.json(
      { error: { code: 'unauthorized', message: 'Sign in.' } },
      { status: 401 },
    );
  }
  const body: unknown = await req.json().catch(() => null);
  const areas = areasOf(body);
  const tags = refreshTagsOf(body);
  // Expire now: the next visitor gets fresh pages, not the stale copy.
  for (const area of areas) revalidateTag(TAGS[area], { expire: 0 });
  for (const tag of tags) revalidateTag(tag, { expire: 0 });
  return NextResponse.json(
    { refreshed: areas, tags },
    { headers: { 'cache-control': 'no-store' } },
  );
}
