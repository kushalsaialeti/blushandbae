import type { CollectionDetail } from '@bb/shared';
import type { ReactNode } from 'react';
import { HeartsBand } from '@/components/brand/HeartsBand';
import { Ornament } from '@/components/brand/Ornament';
import { Placeholder } from '@/components/brand/Placeholder';
import Image from '@/components/ui/Image';
import { splitScript } from '@/lib/format';

/** The collection page around its landing sections (also used by the draft preview). */
export function CollectionView({
  collection: c,
  landing,
  listing,
}: {
  collection: CollectionDetail;
  landing: ReactNode;
  listing: ReactNode;
}) {
  const title = splitScript(c.title);
  return (
    <>
      <HeartsBand aria-labelledby="collection-title">
        <div className="page-x grid grid-cols-[minmax(0,1fr)] items-center gap-6 py-8 lg:grid-cols-[7fr_5fr] lg:gap-14 lg:py-16">
          <div>
            <div className="eyebrow">
              the {c.title} edit · {c.productCount} pieces
            </div>
            <h1 id="collection-title" className="display mt-3 mb-0 text-[44px] lg:text-[80px]">
              {title.plain}
              <span className="script text-[58px] tracking-normal lg:text-[104px]">
                {title.script}
              </span>
            </h1>
            {c.story ? (
              <p className="muted mt-4 mb-0 max-w-[520px] text-[17px] leading-[1.65]">{c.story}</p>
            ) : null}
            <Ornament className="mt-6 max-w-[320px]" />
          </div>
          <div className="relative mx-auto hidden aspect-[3/4] w-full max-w-[360px] overflow-hidden rounded-[999px_999px_14px_14px] lg:block">
            {c.heroImage ? (
              <Image src={c.heroImage} alt="" fill sizes="360px" className="object-cover" preload />
            ) : (
              <Placeholder tone="t3" className="absolute inset-0" />
            )}
          </div>
        </div>
      </HeartsBand>
      {landing}
      {listing}
    </>
  );
}
