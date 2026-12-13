'use client';

import { Gift, House, LayoutGrid, UserRound } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { HeartIcon } from '@/components/product/WishlistButton';
import { cn } from '@/lib/cn';
import { liveLinks } from '@/lib/routes';

const ALL_TABS = [
  { href: '/', label: 'home', icon: 'home' },
  { href: '/shop', label: 'shop', icon: 'shop' },
  { href: '/gifting', label: 'gifting', icon: 'gift' },
  { href: '/wishlist', label: 'wishlist', icon: 'heart' },
  { href: '/account', label: 'account', icon: 'account' },
] as const;

/** Tabs whose page exists today (gifting and account arrive in later phases). */
const TABS = liveLinks(ALL_TABS);

function TabIcon({ icon }: { icon: (typeof ALL_TABS)[number]['icon'] }) {
  const p = { 'aria-hidden': true, size: 20, strokeWidth: 1.6 } as const;
  switch (icon) {
    case 'home':
      return <House {...p} />;
    case 'shop':
      return <LayoutGrid {...p} />;
    case 'gift':
      return <Gift {...p} />;
    case 'heart':
      return <HeartIcon filled={false} size={20} />;
    case 'account':
      return <UserRound {...p} />;
  }
}

/** Sticky bottom tab bar on mobile (HomeMobile.html): home, shop, gifting, wishlist, account. */
export function MobileTabBar() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Quick links"
      style={{ gridTemplateColumns: `repeat(${TABS.length}, minmax(0, 1fr))` }}
      className="fixed inset-x-0 bottom-0 z-30 grid h-[var(--tabbar-h)] items-start pt-[11px] border-t border-line bg-[rgba(255,246,244,0.97)] pb-[env(safe-area-inset-bottom)] text-center text-[10px] tracking-[0.06em] lg:hidden"
    >
      {TABS.map((tab) => {
        const current = tab.href === '/' ? pathname === '/' : pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={current ? 'page' : undefined}
            className={cn(
              'flex min-h-11 flex-col items-center justify-center gap-0.5',
              current ? 'font-semibold text-ink' : 'text-cocoa-700',
            )}
          >
            <TabIcon icon={tab.icon} />
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
