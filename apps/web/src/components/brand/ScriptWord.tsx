import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface ScriptWordProps {
  children: ReactNode;
  /**
   * Font size of the heading it sits in. The script word renders at 1.3× (section 4.2).
   * Omit to inherit via `1.3em`.
   */
  headingSize?: number;
  /** Override colour for dark bands (e.g. "text-paper" on the deeprose band). */
  className?: string;
}

/** The one Pinyon Script rosegold word in every heading: "find your *little* thing". */
export function ScriptWord({ children, headingSize, className }: ScriptWordProps) {
  return (
    <span
      className={cn('script', className)}
      style={{ fontSize: headingSize ? Math.round(headingSize * 1.3) : '1.3em' }}
    >
      {children}
    </span>
  );
}
