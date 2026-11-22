'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { HeartsBand } from '@/components/brand/HeartsBand';
import { buttonClass } from '@/components/ui/Button';

/** On-brand error boundary for checkout (the bag is kept on this device). */
export default function CheckoutError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <HeartsBand aria-labelledby="err-title" className="flex min-h-[60vh] items-center">
      <div className="page-x w-full py-20 text-center">
        <h1 id="err-title" className="display m-0 text-[40px] lg:text-[64px]">
          something went{' '}
          <span className="script text-[52px] tracking-normal lg:text-[84px]">wrong</span>
        </h1>
        <p className="muted mx-auto mt-5 max-w-[440px] text-[16px] leading-[1.6]">
          We couldn’t load checkout just now. Your bag is safe; please try again in a moment.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <button type="button" className={buttonClass({})} onClick={reset}>
            try again
          </button>
          <Link href="/" className={buttonClass({ variant: 'line' })}>
            back home
          </Link>
        </div>
      </div>
    </HeartsBand>
  );
}
