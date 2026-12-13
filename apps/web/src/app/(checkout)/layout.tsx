import { ArrowLeft, Lock } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Wordmark } from '@/components/brand/Wordmark';
import { HydrateStores } from './HydrateStores';

/** Checkout shell (Checkout.html): a quiet header without the store navigation. */
export default function CheckoutLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <a
        href="#main"
        className="sr-only z-[80] rounded-pill bg-ink px-4 py-2 text-paper focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        skip to content
      </a>
      <HydrateStores />
      <header className="border-b border-line bg-paper">
        <div className="mx-auto grid h-16 max-w-[1240px] grid-cols-[1fr_auto_1fr] items-center px-5 lg:h-[76px] lg:px-12">
          <Link
            href="/shop"
            className="flex min-h-11 items-center gap-1.5 justify-self-start text-[14px] text-cocoa-700"
          >
            <ArrowLeft aria-hidden size={16} strokeWidth={1.6} />
            <span className="hidden sm:inline">continue shopping</span>
            <span className="sm:hidden">shop</span>
          </Link>
          <Link href="/" aria-label="blush & bae home" className="tap-44">
            <Wordmark height={36} heightClassName="h-7 lg:h-9" alt="" />
          </Link>
          <span className="flex items-center gap-1.5 justify-self-end text-[13px] text-cocoa-700">
            <Lock aria-hidden size={14} strokeWidth={1.6} />
            <span className="hidden sm:inline">secure checkout</span>
          </span>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="overflow-x-clip outline-none">
        {children}
      </main>
    </>
  );
}
