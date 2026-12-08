'use client';

import type { AdminMe } from '@bb/shared';
import {
  LayoutDashboard,
  Megaphone,
  Menu,
  Package,
  PenLine,
  Search,
  Tag,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Wordmark } from '@/components/brand/Wordmark';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Overlay';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  allowed,
  groupFor,
  mobileTabs,
  navItemFor,
  needFor,
  visibleGroups,
  type NavGroupId,
} from '@/lib/admin-nav';
import { loadAdmin, signOutAdmin, useAdminSession } from '@/lib/admin-session';
import { cn } from '@/lib/cn';
import { CommandPalette } from './CommandPalette';

const TAB_ICONS: Record<NavGroupId, LucideIcon> = {
  overview: LayoutDashboard,
  operations: Package,
  catalogue: Tag,
  studio: PenLine,
  marketing: Megaphone,
  admin: Menu,
};

let started = false;

/** True for the page `href` (the dashboard only matches itself). */
function isActive(pathname: string, href: string): boolean {
  return navItemFor(pathname)?.href === href;
}

/** The grouped page list: the desktop sidebar and the phone "more" sheet share it. */
function NavList({
  admin,
  pathname,
  onNavigate,
}: {
  admin: AdminMe;
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <nav aria-label="Admin" className="flex flex-col gap-5">
      {visibleGroups(admin).map((g) => (
        <div key={g.id}>
          <p
            id={`nav-group-${g.id}`}
            className="m-0 mb-1 px-3 text-[11px] font-medium tracking-[0.14em] text-cocoa-700 uppercase"
          >
            {g.label}
          </p>
          <ul aria-labelledby={`nav-group-${g.id}`} className="m-0 flex list-none flex-col p-0">
            {g.items.map((n) => (
              <li key={n.href}>
                <Link
                  href={n.href}
                  aria-current={isActive(pathname, n.href) ? 'page' : undefined}
                  onClick={onNavigate}
                  className={cn(
                    'flex min-h-11 items-center rounded-[12px] px-3 text-[15px]',
                    isActive(pathname, n.href) ? 'bg-paper font-medium' : 'hover:bg-paper',
                  )}
                >
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Account({ admin, onSignedOut }: { admin: AdminMe; onSignedOut: () => void }) {
  return (
    <div className="flex flex-col gap-2 px-3 text-[13px]">
      <span className="text-cocoa-700">
        {admin.name} · {admin.role === 'super_admin' ? 'owner' : 'admin'}
      </span>
      <Link href="/" className="inline-flex min-h-6 items-center underline">
        view the store
      </Link>
      <Button
        variant="line"
        size="sm"
        className="self-start"
        onClick={() => {
          void signOutAdmin().then(onSignedOut);
        }}
      >
        sign out
      </Button>
    </div>
  );
}

/**
 * Admin chrome. Desktop: a grouped, permission-filtered sidebar. Phones and tablets: a top bar
 * with search and a bottom tab bar (the first areas this admin can open, plus "more" for every
 * page). Ctrl/⌘ K opens the command palette anywhere. Also the sign-in guard and "no access".
 */
export function AdminShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const status = useAdminSession((s) => s.status);
  const admin = useAdminSession((s) => s.admin);
  const [more, setMore] = useState(false);
  const [palette, setPalette] = useState(false);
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
  useEffect(() => {
    if (isLogin || status !== 'signedIn') return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [isLogin, status]);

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

  const ok = allowed(admin, needFor(pathname));
  const tabs = mobileTabs(admin);
  const group = groupFor(pathname);
  const tabbed = tabs.some((t) => t.group === group);
  const signedOut = () => {
    router.replace('/admin/login');
  };
  const openPalette = () => {
    setPalette(true);
  };

  return (
    <div className="min-h-screen bg-paper lg:grid lg:grid-cols-[248px_1fr]">
      <a
        href="#main"
        className="sr-only z-[80] rounded-pill bg-ink px-4 py-2 text-paper focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        skip to content
      </a>

      {/* Phones and tablets: top bar. */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-line bg-paper px-5 py-2 pt-[max(8px,env(safe-area-inset-top))] lg:hidden print:hidden">
        <Link
          href="/admin"
          aria-label="admin dashboard"
          className="inline-flex min-h-11 items-center"
        >
          <Wordmark height={26} alt="blush & bae admin" />
        </Link>
        <button type="button" className="ico" aria-label="Search the admin" onClick={openPalette}>
          <Search aria-hidden size={22} strokeWidth={1.6} />
        </button>
      </header>

      {/* Desktop: sidebar. */}
      <aside className="hidden flex-col gap-5 border-r border-line bg-blush px-3 py-6 lg:sticky lg:top-0 lg:flex lg:h-screen print:hidden">
        <div className="px-3">
          <Wordmark height={32} alt="blush & bae" />
          <div className="eyebrow mt-1">admin</div>
        </div>
        <button
          type="button"
          onClick={openPalette}
          className="mx-1 flex min-h-11 items-center gap-2 rounded-[12px] border border-line bg-paper px-3 text-left text-[14px] text-cocoa-700 hover:border-ink"
        >
          <Search aria-hidden size={16} strokeWidth={1.6} />
          <span className="flex-1">search</span>
          <kbd className="rounded-[6px] border border-line px-1.5 font-[inherit] text-[11px]">
            Ctrl K
          </kbd>
        </button>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <NavList admin={admin} pathname={pathname} />
        </div>
        <Account admin={admin} onSignedOut={signedOut} />
      </aside>

      <main
        id="main"
        tabIndex={-1}
        className="min-w-0 px-5 py-6 pb-[calc(96px+env(safe-area-inset-bottom))] outline-none lg:px-10 lg:py-8"
      >
        {ok ? (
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

      {/* Phones and tablets: bottom tab bar. */}
      <nav
        aria-label="Admin shortcuts"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden"
      >
        <ul
          className="m-0 grid list-none p-0"
          style={{ gridTemplateColumns: `repeat(${String(tabs.length + 1)}, minmax(0, 1fr))` }}
        >
          {tabs.map((t) => {
            const Icon = TAB_ICONS[t.group];
            const on = group === t.group;
            return (
              <li key={t.group}>
                <Link
                  href={t.href}
                  aria-current={on ? 'page' : undefined}
                  className="flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[12px]"
                >
                  <span
                    className={cn(
                      'flex h-7 w-12 items-center justify-center rounded-pill',
                      on ? 'bg-blush text-ink' : 'text-cocoa-700',
                    )}
                  >
                    <Icon aria-hidden size={20} strokeWidth={1.6} />
                  </span>
                  <span className={on ? 'font-medium text-ink' : 'text-cocoa-700'}>{t.label}</span>
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={more}
              onClick={() => {
                setMore(true);
              }}
              className="flex min-h-14 w-full flex-col items-center justify-center gap-0.5 px-1 text-[12px]"
            >
              <span
                className={cn(
                  'flex h-7 w-12 items-center justify-center rounded-pill',
                  !tabbed ? 'bg-blush text-ink' : 'text-cocoa-700',
                )}
              >
                <Menu aria-hidden size={20} strokeWidth={1.6} />
              </span>
              <span className={!tabbed ? 'font-medium text-ink' : 'text-cocoa-700'}>more</span>
            </button>
          </li>
        </ul>
      </nav>

      <Sheet open={more} onOpenChange={setMore} title="menu">
        <div className="mt-2 flex flex-col gap-6 pb-[env(safe-area-inset-bottom)]">
          <NavList
            admin={admin}
            pathname={pathname}
            onNavigate={() => {
              setMore(false);
            }}
          />
          <Account
            admin={admin}
            onSignedOut={() => {
              setMore(false);
              signedOut();
            }}
          />
        </div>
      </Sheet>

      <CommandPalette open={palette} onOpenChange={setPalette} />
    </div>
  );
}
