import type { CSSProperties } from 'react';
import { cn } from '@/lib/cn';

export const PLACEHOLDER_TONES = ['blush', 't2', 't3', 't4', 'dark'] as const;
export type PlaceholderTone = (typeof PLACEHOLDER_TONES)[number];

export interface PlaceholderProps {
  tone?: PlaceholderTone;
  /** Small caption pill, e.g. "on model". */
  label?: string;
  className?: string;
  style?: CSSProperties;
}

/**
 * The "store niche" placeholder from tokens.css (blush block, petal arch, rosegold ring), used
 * until real photography exists. Never grey boxes or stock photos.
 */
export function Placeholder({ tone = 'blush', label, className, style }: PlaceholderProps) {
  return (
    <span aria-hidden className={cn('ph block', tone !== 'blush' && tone, className)} style={style}>
      {label ? <span className="lab">{label}</span> : null}
    </span>
  );
}

/** Stable tone for an item so the same product always gets the same placeholder. */
export function toneFor(key: string): PlaceholderTone {
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) | 0;
  const tones = ['blush', 't2', 't3', 't4'] as const;
  return tones[Math.abs(hash) % tones.length] ?? 'blush';
}
