/**
 * GET /api/cron/run-schedules: a scheduler (Vercel Cron, or any cron service) calls this every
 * few minutes with `Authorization: Bearer <CRON_SECRET>`. It asks the API to run due scheduled
 * publishes, which also wakes an API host that sleeps when idle. Scheduled content already shows
 * on time without it (the API serves a due schedule when read); this makes it permanent and
 * refreshes the shop's cache promptly. Without CRON_SECRET set, the route answers 404.
 */
import { type NextRequest, NextResponse } from 'next/server';
import { sameSecret } from '@/lib/internal-secret';

export const dynamic = 'force-dynamic';

const API_URL = process.env.API_URL ?? 'http://localhost:4000';

export async function GET(req: NextRequest): Promise<NextResponse> {
  const bearer = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const internal = process.env.INTERNAL_API_SECRET;
  if (!sameSecret(bearer, process.env.CRON_SECRET) || !internal) {
    return NextResponse.json(
      { error: { code: 'not_found', message: 'Not found.' } },
      { status: 404 },
    );
  }
  const res = await fetch(`${API_URL}/api/internal/run-schedules`, {
    method: 'POST',
    headers: { accept: 'application/json', 'x-bb-client': 'web', 'x-bb-internal': internal },
    cache: 'no-store',
    // A sleeping API host can take longer than this to start; the request still wakes it, and
    // its own sweep runs as soon as it's up.
    signal: AbortSignal.timeout(9_000),
  }).catch(() => null);
  if (!res?.ok) {
    return NextResponse.json(
      { ok: false, status: res?.status ?? null },
      { status: 202, headers: { 'cache-control': 'no-store' } },
    );
  }
  const result: unknown = await res.json().catch(() => null);
  return NextResponse.json({ ok: true, result }, { headers: { 'cache-control': 'no-store' } });
}
