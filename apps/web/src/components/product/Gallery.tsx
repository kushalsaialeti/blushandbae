'use client';

import type { PersonalisationFont } from '@bb/shared';
import Image from 'next/image';
import { useRef, useState, type CSSProperties } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Placeholder } from '@/components/brand/Placeholder';
import { cn } from '@/lib/cn';

/** Splits text into user-perceived characters (keeps Indic clusters and emoji whole). */
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
function graphemes(text: string): string[] {
  return Array.from(segmenter.segment(text), (s) => s.segment);
}

export const FONT_FAMILY: Record<PersonalisationFont, string> = {
  script: 'var(--font-script)',
  clean: 'var(--font-sans)',
  cute: 'var(--font-hand)',
};

export interface GalleryProps {
  name: string;
  images: readonly string[];
  /** Index of the selected variant's image (switches the main photo). */
  activeImage: number;
  /** Tints the placeholder with the selected colour until real photos exist. */
  tint: string | null;
  /** Live personalisation preview printed on the photo. */
  preview: { text: string; font: PersonalisationFont } | null;
  customisable: boolean;
}

/**
 * Arched gallery (PDP.html): vertical thumbnails + main 4:5 arch on desktop, a full-width swipe
 * strip with dots on mobile. The variant change cross-fades; the typed name appears letter by
 * letter in the chosen font.
 */
export function Gallery({ name, images, activeImage, tint, preview, customisable }: GalleryProps) {
  const [picked, setPicked] = useState<number | null>(null);
  const [lastVariantImage, setLastVariantImage] = useState(activeImage);
  // A new variant photo wins over the shopper's earlier thumbnail choice.
  if (lastVariantImage !== activeImage) {
    setLastVariantImage(activeImage);
    setPicked(null);
  }
  const strip = useRef<HTMLDivElement>(null);
  const count = Math.max(images.length, 1);
  const current = Math.min(picked ?? activeImage, count - 1);

  /** Mobile thumbnail tap: slide the swipe strip to that photo. */
  const showOnStrip = (i: number) => {
    setPicked(i);
    const el = strip.current;
    if (!el) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ left: i * el.clientWidth, behavior: reduced ? 'auto' : 'smooth' });
  };

  const thumb = (i: number, size: string) =>
    images[i] ? (
      <Image src={images[i]} alt="" fill sizes={size} className="object-cover" />
    ) : (
      <Placeholder className="absolute inset-0" />
    );

  const ring = (on: boolean) => ({
    boxShadow: on ? '0 0 0 2px var(--color-paper), 0 0 0 3.5px var(--color-ink)' : 'none',
  });

  const tintStyle: CSSProperties | undefined = tint
    ? { background: `color-mix(in srgb, ${tint} 45%, var(--color-blush))` }
    : undefined;

  const slide = (i: number, eager: boolean) => {
    const src = images[i];
    return src ? (
      <Image
        src={src}
        alt={i === 0 ? name : `${name}, photo ${i + 1}`}
        fill
        priority={eager}
        sizes="(min-width: 1024px) 480px, 100vw"
        className="object-cover"
      />
    ) : (
      <Placeholder className="absolute inset-0" style={tintStyle} />
    );
  };

  const overlay = preview ? (
    <span
      className="pointer-events-none absolute inset-x-[22%] top-[44%] z-[2] text-center leading-none break-words text-rose"
      style={{
        fontFamily: FONT_FAMILY[preview.font],
        fontSize: `clamp(20px, ${preview.text.length > 8 ? 5 : 7}vw, ${preview.text.length > 8 ? 40 : 54}px)`,
      }}
    >
      <span className="sr-only">Preview: </span>
      {graphemes(preview.text || 'her name').map((ch, i) => (
        <span
          key={i}
          className="letter-in"
          aria-hidden
          style={{ animationDelay: `${Math.min(i, 12) * 0.02}s` }}
        >
          {ch}
        </span>
      ))}
      <span className="sr-only">{preview.text || 'her name'}</span>
    </span>
  ) : null;

  return (
    <div className="lg:sticky lg:top-[100px] lg:grid lg:grid-cols-[76px_1fr] lg:gap-4">
      {/* desktop thumbnails */}
      {count > 1 ? (
        <div className="hidden flex-col gap-3 lg:flex" role="group" aria-label="Photos">
          {Array.from({ length: count }, (_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                setPicked(i);
              }}
              aria-label={`View photo ${i + 1}`}
              aria-pressed={current === i}
              className="relative h-[95px] w-[76px] overflow-hidden rounded-[38px_38px_8px_8px] border-0 p-0 transition-shadow duration-200"
              style={ring(current === i)}
            >
              {thumb(i, '76px')}
            </button>
          ))}
        </div>
      ) : (
        <div className="hidden lg:block" />
      )}

      {/* desktop main photo */}
      <div className="relative hidden aspect-[4/5] overflow-hidden rounded-[280px_280px_20px_20px] bg-blush lg:block">
        <div key={`${current}-${tint ?? ''}`} className="fade-in absolute inset-0">
          {slide(current, true)}
        </div>
        {overlay}
        {customisable ? (
          <Badge className="absolute top-[24%] left-[18px] z-[3]">customise ✨</Badge>
        ) : null}
        <span className="absolute bottom-[18px] left-[18px] z-[3] rounded-pill bg-paper/85 px-2.5 py-1 text-[10px] tracking-[0.16em] text-cocoa-700">
          {preview ? 'live preview · ' : ''}photo {current + 1} of {count}
        </span>
      </div>

      {/* mobile swipe strip */}
      <div className="relative -mx-5 lg:hidden">
        <div
          ref={strip}
          className="no-scrollbar flex h-[400px] snap-x snap-mandatory overflow-x-auto"
          onScroll={(e) => {
            const el = e.currentTarget;
            const i = Math.round(el.scrollLeft / el.clientWidth);
            if (i !== current) setPicked(i);
          }}
          aria-label="Photos, swipe to see more"
          role="group"
        >
          {Array.from({ length: count }, (_, i) => (
            <div key={i} className="relative w-full shrink-0 snap-center bg-blush">
              {slide(i, i === 0)}
              {i === 0 ? overlay : null}
            </div>
          ))}
        </div>
        {customisable ? <Badge className="absolute top-4 left-4 z-[3]">customise ✨</Badge> : null}
        {count > 1 ? (
          <div className="absolute inset-x-0 bottom-3.5 flex justify-center gap-1.5" aria-hidden>
            {Array.from({ length: count }, (_, i) => (
              <span
                key={i}
                className={cn(
                  'h-1 rounded-[4px] transition-all duration-300',
                  current === i ? 'w-5 bg-ink' : 'w-1.5 bg-ink/25',
                )}
              />
            ))}
          </div>
        ) : null}
      </div>

      {/* mobile thumbnails */}
      {count > 1 ? (
        <div
          className="no-scrollbar mt-3 flex gap-2.5 overflow-x-auto py-1 lg:hidden"
          role="group"
          aria-label="Photos"
        >
          {Array.from({ length: count }, (_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                showOnStrip(i);
              }}
              aria-label={`View photo ${i + 1}`}
              aria-pressed={current === i}
              className="relative ml-[3px] h-[70px] w-[56px] shrink-0 overflow-hidden rounded-[28px_28px_6px_6px] border-0 p-0 transition-shadow duration-200"
              style={ring(current === i)}
            >
              {thumb(i, '56px')}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
