import type { ReactNode } from 'react';
import { HeartsBand } from '@/components/brand/HeartsBand';
import { StudioTabs } from '@/components/gifting/StudioTabs';

/** The Gifting Studio header (Gifting.html): "gifts, made personal" and the three modes. */
export default function GiftingLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <HeartsBand aria-labelledby="studio-title">
        <div className="page-x flex flex-col gap-5 pt-7 pb-6 lg:flex-row lg:items-end lg:justify-between lg:pt-9 lg:pb-[30px]">
          <div>
            <div className="eyebrow">the gifting studio</div>
            <h1
              id="studio-title"
              className="mt-2 mb-0 text-[40px] leading-none font-light tracking-[0.05em] text-cocoa lg:text-[60px]"
            >
              gifts,{' '}
              <span className="script text-[52px] tracking-normal lg:text-[76px]">
                made personal
              </span>
            </h1>
          </div>
          <StudioTabs />
        </div>
      </HeartsBand>
      {children}
    </>
  );
}
