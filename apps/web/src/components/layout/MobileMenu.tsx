'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { Wordmark } from '@/components/brand/Wordmark';
import { Drawer } from '@/components/ui/Overlay';
import { useContent } from '@/components/content/ContentProvider';
import { liveLinks } from '@/lib/routes';
import { whatsappUrl } from '@/lib/site-content';

const extras = [
  { label: 'my account', href: '/account' },
  { label: 'track order', href: '/track' },
];

export interface MobileMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Mobile navigation: a 320 px drawer from the left with staggered links (HomeMobile.html). */
export function MobileMenu({ open, onOpenChange }: MobileMenuProps) {
  const { navigation, store, published } = useContent();
  const mobileMenu = liveLinks(navigation.mobile, published);
  const wa = whatsappUrl(store);
  const close = () => {
    onOpenChange(false);
  };
  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      side="left"
      width={320}
      title="menu"
      header={<Wordmark height={24} alt="blush & bae menu" />}
    >
      <nav aria-label="Mobile" className="flex-1 overflow-y-auto px-[22px] pb-6">
        <ul className="m-0 mt-2 list-none p-0">
          {mobileMenu.map((item, i) => (
            <li
              key={item.href + item.label}
              className="rise"
              style={{ animationDelay: `${Math.min(i, 5) * 0.03}s`, animationDuration: '0.32s' }}
            >
              <Link
                href={item.href}
                onClick={close}
                className="flex min-h-11 items-center justify-between border-b border-line py-4 text-[19px] font-light tracking-[0.05em]"
              >
                {item.label}
                <ChevronRight aria-hidden size={18} strokeWidth={1.6} className="text-rosegold" />
              </Link>
            </li>
          ))}
        </ul>
        {extras.length ? (
          <div className="mt-5 flex flex-col gap-1 text-[15px]">
            {extras.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                onClick={close}
                className="flex min-h-11 items-center"
              >
                {l.label}
              </Link>
            ))}
          </div>
        ) : null}
        {wa ? (
          <a
            href={wa}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-[22px] block rounded-[18px] bg-blush p-[18px] text-[14px]"
          >
            chat with us on WhatsApp
            {store.whatsappHours ? (
              <span className="muted block">replies in minutes, {store.whatsappHours}</span>
            ) : null}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : null}
      </nav>
    </Drawer>
  );
}
