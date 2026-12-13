'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { ScriptWord } from '@/components/brand/ScriptWord';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/lib/cn';
import { signOut, useSessionStore } from '@/lib/session';

const NAV = [
  { href: '/account', label: 'orders' },
  { href: '/account/addresses', label: 'addresses' },
  { href: '/account/profile', label: 'profile' },
  { href: '/wishlist', label: 'wishlist' },
] as const;

/** Account pages: signed-in only (guests go to sign in and come back), with the account nav. */
export function AccountShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const status = useSessionStore((s) => s.status);
  const user = useSessionStore((s) => s.user);

  useEffect(() => {
    if (status === 'guest') router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [status, pathname, router]);

  if (status !== 'signedIn' || !user) {
    return (
      <div className="page-x py-12" aria-busy="true">
        <p className="sr-only" role="status">
          Loading your account
        </p>
        <Skeleton className="h-12 w-64 rounded-[14px]" />
        <Skeleton className="mt-6 h-40 w-full rounded-[20px]" />
      </div>
    );
  }

  const first = user.name.trim().split(/\s+/)[0]?.toLowerCase() ?? 'bae';
  const current = (href: string) =>
    href === '/account'
      ? pathname === '/account' || pathname.startsWith('/account/orders')
      : pathname.startsWith(href);

  return (
    <div className="page-x grid grid-cols-[minmax(0,1fr)] items-start gap-8 py-8 lg:grid-cols-[220px_1fr] lg:gap-12 lg:py-12">
      <div className="lg:col-span-2">
        <div className="eyebrow">my account</div>
        <h1 className="mt-2 mb-0 text-[36px] font-light tracking-[0.05em] text-cocoa lg:text-[48px]">
          hi, <ScriptWord headingSize={48}>{first}</ScriptWord>
        </h1>
      </div>
      <nav aria-label="Account" className="lg:sticky lg:top-28">
        <ul className="no-scrollbar m-0 flex list-none gap-1.5 overflow-x-auto p-0 lg:flex-col">
          {NAV.map((n) => (
            <li key={n.href} className="shrink-0">
              <Link
                href={n.href}
                aria-current={current(n.href) ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 items-center rounded-[14px] px-4 text-[15px]',
                  current(n.href) ? 'bg-blush font-medium' : 'hover:bg-blush',
                )}
              >
                {n.label}
              </Link>
            </li>
          ))}
          <li className="shrink-0">
            <Button
              variant="line"
              size="sm"
              className="lg:mt-3"
              onClick={() => {
                void signOut().then(() => {
                  router.replace('/');
                });
              }}
            >
              sign out
            </Button>
          </li>
        </ul>
      </nav>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
