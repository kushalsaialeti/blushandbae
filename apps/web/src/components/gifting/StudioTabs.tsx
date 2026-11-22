'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/cn';

const MODES = [
  { href: '/gifting/build', label: 'build your own' },
  { href: '/gifting', label: 'ready bundles' },
  { href: '/gifting/finder', label: 'gift finder' },
] as const;

/** The three studio modes (section 5.4). They are pages, so links with aria-current. */
export function StudioTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Gifting Studio" className="no-scrollbar overflow-x-auto">
      <ul className="m-0 flex w-max list-none gap-1.5 rounded-pill bg-paper p-1.5">
        {MODES.map((m) => {
          const on = pathname === m.href;
          return (
            <li key={m.href}>
              <Link
                href={m.href}
                aria-current={on ? 'page' : undefined}
                className={cn('chip h-[42px] border-0 px-[22px]', on && 'on')}
              >
                {m.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
