import Image from 'next/image';
import { cn } from '@/lib/cn';

const RATIO = 1200 / 203;

export interface WordmarkProps {
  /** Rendered height in px (header 38, mobile 24, footer 40). */
  height: number;
  /** cocoa on light backgrounds, ivory on the deeprose footer. */
  tone?: 'cocoa' | 'ivory';
  /** Set for the header wordmark (above the fold on every page). */
  priority?: boolean;
  /** Empty when a parent link already carries the accessible name. */
  alt?: string;
  /** Responsive height classes (e.g. "h-6 lg:h-[38px]"); `height` then only sets the intrinsic size. */
  heightClassName?: string;
  /**
   * Size by width instead: the wordmark fills its container up to this many px and keeps its
   * aspect ratio (large display uses).
   */
  maxWidth?: number;
  className?: string;
}

/** The logo wordmark: lowercase, widely spaced letters with heart counters. */
export function Wordmark({
  height,
  tone = 'cocoa',
  priority = false,
  alt = 'blush & bae',
  heightClassName,
  maxWidth,
  className,
}: WordmarkProps) {
  const width = maxWidth ?? Math.round(height * RATIO);
  const intrinsicHeight = maxWidth ? Math.round(maxWidth / RATIO) : height;
  const style = maxWidth
    ? { width: '100%', maxWidth, height: 'auto' }
    : heightClassName
      ? undefined
      : // Explicit width, not 'auto': the resized file's rounded height would skew an auto width.
        { height, width };
  return (
    <Image
      src={tone === 'ivory' ? '/brand/wordmark-ivory.png' : '/brand/wordmark.png'}
      alt={alt}
      width={width}
      height={intrinsicHeight}
      priority={priority}
      sizes={`${width}px`}
      className={cn('block max-w-full', heightClassName && 'w-auto', heightClassName, className)}
      style={style}
    />
  );
}
