/**
 * POST /api/internal/storefront-refresh { areas: ['content'] }: the API calls this right after a
 * publish (including a scheduled one, with no admin in the browser) so the shop drops its cached
 * website content at once. Signed with INTERNAL_API_SECRET; anything else gets a 404. Served by
 * Next.js itself (filesystem routes run before the /api proxy).
 */
import { revalidateTag } from 'next/cache';
import { type NextRequest, NextResponse } from 'next/server';
import { sameSecret } from '@/lib/internal-secret';
import { CONTENT_TAG } from '@/lib/server';

export async function POST(req: NextRequest): Promise<NextResponse> {
  if (!sameSecret(req.headers.get('x-bb-internal'), process.env.INTERNAL_API_SECRET)) {
    return NextResponse.json(
      { error: { code: 'not_found', message: 'Not found.' } },
      { status: 404 },
    );
  }
  const body: unknown = await req.json().catch(() => null);
  const areas =
    typeof body === 'object' && body !== null && 'areas' in body && Array.isArray(body.areas)
      ? body.areas
      : [];
  const refreshed = areas.includes('content') ? ['content'] : [];
  // Expire now: the next visitor gets fresh pages, not the stale copy.
  if (refreshed.length) revalidateTag(CONTENT_TAG, { expire: 0 });
  return NextResponse.json({ refreshed }, { headers: { 'cache-control': 'no-store' } });
}
