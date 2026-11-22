import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface SectionHeadingProps {
  id: string;
  eyebrow?: string;
  /** Plain lowercase words before the script phrase. */
  before?: string;
  /** The one Pinyon Script phrase (rosegold, 1.33× the heading). */
  script: string;
  after?: string;
  align?: 'left' | 'center';
  /** Right-hand content on wide screens (arrows, "view all", a short paragraph). */
  aside?: ReactNode;
  className?: string;
}

/** "find your *little* thing": eyebrow + lowercase Jost heading with one script word. */
export function SectionHeading({
  id,
  eyebrow,
  before,
  script,
  after,
  align = 'left',
  aside,
  className,
}: SectionHeadingProps) {
  return (
    <div
      className={cn(
        'flex items-end justify-between gap-4',
        align === 'center' && 'flex-col items-center text-center',
        className,
      )}
    >
      <div>
        {eyebrow ? <div className="eyebrow text-[11px] lg:text-[12px]">{eyebrow}</div> : null}
        <h2 id={id} className="h2">
          {before ? `${before} ` : null}
          <span className="script text-[42px] lg:text-[64px]">{script}</span>
          {after ? ` ${after}` : null}
        </h2>
      </div>
      {aside}
    </div>
  );
}
