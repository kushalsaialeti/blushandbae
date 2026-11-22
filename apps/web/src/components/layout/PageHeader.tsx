import type { ReactNode } from 'react';
import { Ornament } from '@/components/brand/Ornament';

export interface PageHeaderProps {
  id: string;
  eyebrow?: string;
  /** Plain lowercase words before the script word. */
  before?: string;
  /** The one Pinyon Script word. */
  script: string;
  after?: string;
  children?: ReactNode;
}

/**
 * The page's h1 ("your *wishlist*") for the simple pages without an artboard of their own
 * (wishlist, about, contact, policies). On paper, because the script colour reaches its
 * approved 3.1:1 only there (2.8:1 on blush). Same type scale as `.h2`.
 */
export function PageHeader({ id, eyebrow, before, script, after, children }: PageHeaderProps) {
  return (
    <section aria-labelledby={id} className="border-b border-line bg-paper">
      <div className="page-x py-10 lg:py-16">
        {eyebrow ? <div className="eyebrow">{eyebrow}</div> : null}
        <h1 id={id} className="h2 mt-2 mb-0">
          {before ? `${before} ` : null}
          <span className="script text-[42px] tracking-normal lg:text-[64px]">{script}</span>
          {after ? ` ${after}` : null}
        </h1>
        {children ? (
          <div className="muted mt-4 max-w-[560px] text-[16px] leading-[1.65] lg:text-[17px]">
            {children}
          </div>
        ) : null}
        <Ornament className="mt-6 max-w-[280px]" />
      </div>
    </section>
  );
}
