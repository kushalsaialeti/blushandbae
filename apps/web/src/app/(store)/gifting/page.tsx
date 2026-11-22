import type { BundlesResponse } from '@bb/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BundleCard } from '@/components/gifting/BundleCard';
import { buttonClass } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { apiGet } from '@/lib/server';

export const metadata: Metadata = {
  title: 'gifting studio · ready bundles',
  description: 'Ready-made gift boxes, packed by hand with a handwritten note.',
  alternates: { canonical: '/gifting' },
};

/** Chip order from the canvas; any other occasion an admin adds follows. */
const ORDER = ['birthday', 'bestie', 'anniversary', 'rakhi & diwali', 'under ₹999'];

function chipHref(occasion: string | null) {
  return occasion ? `/gifting?occasion=${encodeURIComponent(occasion)}` : '/gifting';
}

/** Ready bundles (section 5.4): occasion chips and bundle cards. */
export default async function BundlesPage(props: PageProps<'/gifting'>) {
  const sp = await props.searchParams;
  const occasion = typeof sp.occasion === 'string' ? sp.occasion.slice(0, 40) : null;
  const data = await apiGet<BundlesResponse>(
    `/gifting/bundles${occasion ? `?occasion=${encodeURIComponent(occasion)}` : ''}`,
    { tags: ['gifting'] },
  );
  const occasions = [...data.occasions].sort(
    (a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99),
  );
  return (
    <section aria-labelledby="bundles-title" className="page-x pt-8 pb-24 lg:pt-9">
      <h2 id="bundles-title" className="h2 m-0">
        ready <span className="script text-[40px] lg:text-[62px]">bundles</span>
      </h2>
      <nav aria-label="Occasions" className="no-scrollbar mt-5 mb-7 overflow-x-auto">
        <ul className="m-0 flex w-max list-none gap-2 p-0">
          {[null, ...occasions].map((o) => (
            <li key={o ?? 'all'}>
              <Link
                href={chipHref(o)}
                scroll={false}
                aria-current={o === occasion ? 'page' : undefined}
                className={cn('chip', o === occasion && 'on')}
              >
                {o ?? 'all'}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {data.bundles.length ? (
        <ul className="m-0 grid list-none grid-cols-1 gap-7 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {data.bundles.map((b, i) => (
            <li key={b.product.id}>
              <BundleCard bundle={b} priority={i < 2} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-start gap-4 py-10">
          <p className="m-0 text-[16px]">No ready bundles for this occasion yet.</p>
          <Link href="/gifting/build" className={buttonClass({ variant: 'dark' })}>
            build your own box
          </Link>
        </div>
      )}
    </section>
  );
}
