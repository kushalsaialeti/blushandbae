'use client';

import Link from 'next/link';
import { Placeholder } from '@/components/brand/Placeholder';
import { ScriptWord } from '@/components/brand/ScriptWord';
import { cn } from '@/lib/cn';
import { megaMenuColumns } from '@/lib/navigation';
import { isLive } from '@/lib/routes';

/** The gifting studio promo tile appears once the studio exists (Phase 5). */
const showGiftingTile = isLive('/gifting');

export interface MegaMenuProps {
  id: string;
  onNavigate: () => void;
}

/**
 * The "shop" mega menu: 4 link columns + a gifting studio promo tile. The panel drops 8 px and
 * fades in (200 ms); columns rise with a 40 ms stagger. Positioned against the sticky header.
 */
export function MegaMenu({ id, onNavigate }: MegaMenuProps) {
  return (
    <div
      id={id}
      className="drop-in absolute inset-x-0 top-full border-b border-line bg-paper shadow-[var(--shadow-menu)]"
    >
      <div
        className={cn(
          'mx-auto grid max-w-[1440px] gap-10 px-12 pt-9 pb-11',
          showGiftingTile
            ? 'grid-cols-[repeat(4,minmax(0,1fr))_1.5fr]'
            : 'grid-cols-[repeat(4,minmax(0,1fr))]',
        )}
      >
        {megaMenuColumns.map((col, i) => (
          <div
            key={col.title}
            className="rise flex flex-col gap-[11px] text-[15px] normal-case"
            style={{ animationDelay: `${i * 0.04}s`, animationDuration: '0.32s' }}
          >
            <div className="eyebrow mb-1">{col.title}</div>
            {col.links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                onClick={onNavigate}
                className="w-fit py-0.5 tracking-normal lowercase after:hidden hover:text-rose"
              >
                {l.label}
              </Link>
            ))}
          </div>
        ))}
        {showGiftingTile ? (
          <Link
            href="/gifting"
            onClick={onNavigate}
            className="rise relative block h-[250px] overflow-hidden rounded-[120px_120px_12px_12px] after:hidden"
            style={{ animationDelay: '0.14s', animationDuration: '0.32s' }}
          >
            <Placeholder tone="t3" className="absolute inset-0" />
            <span className="absolute right-6 bottom-[22px] left-6 block">
              <span className="eyebrow block">gifting studio</span>
              <span className="block text-[26px] font-light tracking-[0.04em] text-ink normal-case">
                build her a box, <ScriptWord headingSize={26}>your way</ScriptWord>
              </span>
            </span>
          </Link>
        ) : null}
      </div>
    </div>
  );
}
