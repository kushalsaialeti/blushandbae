'use client';

import type { Permission } from '@bb/shared';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Wordmark } from '@/components/brand/Wordmark';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { can, loadAdmin, signOutAdmin, useAdminSession } from '@/lib/admin-session';
import { cn } from '@/lib/cn';

type Need = Permission | 'super' | null;

export const ADMIN_NAV: { href: string; label: string; need: Need }[] = [
  { href: '/admin', label: 'dashboard', need: null },
  { href: '/admin/orders', label: 'orders', need: 'orders' },
  { href: '/admin/products', label: 'products', need: 'products' },
  { href: '/admin/categories', label: 'categories', need: 'products' },
  { href: '/admin/collections', label: 'collections', need: 'products' },
  { href: '/admin/gift-boxes', label: 'gift box setup', need: 'products' },
  { href: '/admin/reviews', label: 'reviews', need: 'products' },
  { href: '/admin/content', label: 'website content', need: 'content' },
  { href: '/admin/settings', label: 'COD & checkout', need: 'settings' },
  { href: '/admin/coupons', label: 'coupons', need: 'coupons' },
  { href: '/admin/customers', label: 'customers', need: 'customers' },
  { href: '/admin/team', label: 'team', need: 'super' },
  { href: '/admin/audit', label: 'audit log', need: 'super' },
];

/** The permission a path needs (longest matching nav prefix). */
export function needFor(pathname: string): Need {
  const match = ADMIN_NAV.filter(
    (n) => n.href !== '/admin' && (pathname === n.href || pathname.startsWith(`${n.href}/`)),
  ).sort((a, b) => b.href.length - a.href.length)[0];
  return match?.need ?? null;
}

let started = false;

/** Admin chrome: permission-filtered sidebar, sign-in guard and the "no access" state. */
export function AdminShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const status = useAdminSession((s) => s.status);
  const admin = useAdminSession((s) => s.admin);
  const [menu, setMenu] = useState(false);
  const isLogin = pathname === '/admin/login';

  useEffect(() => {
    // The sign-in page sets the session itself; elsewhere, look for an existing one once.
    if (started || isLogin) return;
    started = true;
    void loadAdmin();
  }, [isLogin]);
  useEffect(() => {
    if (status === 'guest' && !isLogin) {
      router.replace(`/admin/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [status, isLogin, pathname, router]);

  if (isLogin) return <main id="main">{children}</main>;
  if (status !== 'signedIn' || !admin) {
    return (
      <div className="p-8" aria-busy="true">
        <p className="sr-only" role="status">
          Loading the admin
        </p>
        <Skeleton className="h-10 w-48 rounded-[12px]" />
      </div>
    );
  }

  const need = needFor(pathname);
  const allowed = need === null || can(admin, need);
  const items = ADMIN_NAV.filter((n) => n.need === null || can(admin, n.need));
  const active = (href: string) =>
    href === '/admin'
      ? pathname === '/admin'
      : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="min-h-screen bg-paper lg:grid lg:grid-cols-[240px_1fr]">
      <a
        href="#main"
        className="sr-only z-[80] rounded-pill bg-ink px-4 py-2 text-paper focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        skip to content
      </a>
      <header className="flex items-center justify-between border-b border-line px-5 py-3 lg:hidden print:hidden">
        <Wordmark height={28} alt="blush & bae admin" />
        <Button
          variant="line"
          size="sm"
          aria-expanded={menu}
          aria-controls="admin-nav"
          onClick={() => {
            setMenu((m) => !m);
          }}
        >
          menu
        </Button>
      </header>
      <aside
        id="admin-nav"
        className={cn(
          'flex-col gap-6 border-r border-line bg-blush px-4 py-6 lg:sticky lg:top-0 lg:flex lg:h-screen print:hidden',
          menu ? 'flex' : 'hidden',
        )}
      >
        <div className="hidden px-2 lg:block">
          <Wordmark height={32} alt="blush & bae" />
          <div className="eyebrow mt-1">admin</div>
        </div>
        <nav aria-label="Admin" className="flex-1 overflow-y-auto">
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {items.map((n) => (
              <li key={n.href}>
                <Link
                  href={n.href}
                  aria-current={active(n.href) ? 'page' : undefined}
                  onClick={() => {
                    setMenu(false);
                  }}
                  className={cn(
                    'flex min-h-11 items-center rounded-[12px] px-3 text-[15px]',
                    active(n.href) ? 'bg-paper font-medium' : 'hover:bg-paper',
                  )}
                >
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex flex-col gap-2 px-2 text-[13px]">
          <span className="text-cocoa-700">
            {admin.name} · {admin.role === 'super_admin' ? 'owner' : 'admin'}
          </span>
          <Link href="/" className="underline">
            view the store
          </Link>
          <Button
            variant="line"
            size="sm"
            className="self-start"
            onClick={() => {
              void signOutAdmin().then(() => {
                router.replace('/admin/login');
              });
            }}
          >
            sign out
          </Button>
        </div>
      </aside>
      <main id="main" tabIndex={-1} className="min-w-0 px-5 py-6 outline-none lg:px-10 lg:py-8">
        {allowed ? (
          children
        ) : (
          <section aria-labelledby="no-access" className="flex max-w-[520px] flex-col gap-3 py-10">
            <h1 id="no-access" className="m-0 text-[30px] font-light text-cocoa">
              no access
            </h1>
            <p className="muted m-0">
              Your account doesn’t include this area. Ask the owner if you need it.
            </p>
            <Link href="/admin" className="underline">
              back to the dashboard
            </Link>
          </section>
        )}
      </main>
    </div>
  );
}
