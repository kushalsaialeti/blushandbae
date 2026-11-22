import Link from 'next/link';
import { HeartsBand } from '@/components/brand/HeartsBand';
import { Ornament } from '@/components/brand/Ornament';
import { buttonClass } from '@/components/ui/Button';

/** On-brand 404. */
export function NotFoundContent() {
  return (
    <HeartsBand aria-labelledby="nf-title" className="flex min-h-[70vh] items-center">
      <div className="page-x w-full py-20 text-center">
        <div className="eyebrow">404</div>
        <h1 id="nf-title" className="display mt-3 mb-0 text-[44px] lg:text-[72px]">
          this page went{' '}
          <span className="script text-[58px] tracking-normal lg:text-[94px]">missing</span>
        </h1>
        <Ornament className="mx-auto mt-5 max-w-[320px]" />
        <p className="muted mx-auto mt-5 max-w-[440px] text-[16px] leading-[1.6]">
          The link may be old, or the piece may have sold out for good. Let’s find you something
          lovely instead.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link href="/shop?sort=newest" className={buttonClass({})}>
            shop new in
          </Link>
          <Link href="/" className={buttonClass({ variant: 'line' })}>
            back home
          </Link>
        </div>
      </div>
    </HeartsBand>
  );
}
