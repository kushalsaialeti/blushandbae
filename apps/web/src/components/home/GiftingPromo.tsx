import type { SectionProps } from '@bb/shared';
import Link from 'next/link';
import { HeartsBand } from '@/components/brand/HeartsBand';
import { Placeholder, type PlaceholderTone } from '@/components/brand/Placeholder';
import { buttonClass } from '@/components/ui/Button';

const BOX: (PlaceholderTone | null)[] = ['blush', 't4', 't3', 't2', null, null];

/** Gifting Studio promo on blush with hearts: a box where four items fly in, three steps. */
export function GiftingPromo({ content }: { content: SectionProps<'studio'> }) {
  const STEPS = content.steps;
  return (
    <HeartsBand aria-labelledby="studio-title" className="reveal mt-0 lg:mt-24">
      <div className="page-x grid grid-cols-[minmax(0,1fr)] items-center gap-4 py-9 lg:grid-cols-2 lg:gap-16 lg:py-[88px]">
        <div
          className="relative flex h-[210px] items-center justify-center lg:h-[440px]"
          aria-hidden
        >
          <div className="absolute size-[200px] rounded-full bg-paper lg:size-[400px]" />
          <div className="absolute hidden size-[420px] rounded-full border-[1.5px] border-rosegold opacity-60 lg:block" />
          <div className="rise relative grid h-[140px] w-[200px] grid-cols-3 gap-[7px] rounded-[12px] border border-line bg-paper p-2.5 shadow-[0_24px_60px_-20px_rgba(143,79,85,0.45)] lg:h-[210px] lg:w-[300px] lg:gap-2.5 lg:rounded-[14px] lg:p-4">
            {BOX.map((tone, i) =>
              tone ? (
                <Placeholder
                  key={i}
                  tone={tone}
                  className="flyin rounded-[8px] lg:rounded-[10px]"
                  style={{ animationDelay: `${0.2 + i * 0.15}s` }}
                />
              ) : (
                <span
                  key={i}
                  className="rounded-[8px] border-[1.5px] border-dashed border-line lg:rounded-[10px]"
                />
              ),
            )}
            <span className="absolute -top-2.5 -bottom-2.5 left-1/2 w-3 -translate-x-1/2 rounded-[2px] bg-rosegold lg:-top-4 lg:-bottom-4 lg:w-4" />
          </div>
          <div className="rise d3 absolute right-1 bottom-1.5 -rotate-3 rounded-[10px] bg-paper px-2.5 py-1.5 shadow-[0_10px_24px_-12px_rgba(143,79,85,0.5)] lg:right-[30px] lg:bottom-[50px] lg:rounded-[12px] lg:px-[18px] lg:py-3">
            <span className="hand text-[18px] text-cocoa-700 lg:text-[26px]">{content.note}</span>
          </div>
        </div>

        <div>
          {content.eyebrow ? (
            <div className="eyebrow text-[11px] lg:text-[12px]">{content.eyebrow}</div>
          ) : null}
          <h2 id="studio-title" className="h2 lg:text-[58px] lg:leading-[1.02]">
            {content.heading.before ? `${content.heading.before} ` : null}
            <span className="script text-[44px] lg:text-[72px]">{content.heading.script}</span>
            {content.heading.after ? ` ${content.heading.after}` : null}
          </h2>
          <ol className="m-0 mt-4 grid list-none grid-cols-3 gap-2 p-0 text-center text-[12px] lg:mt-[30px] lg:flex lg:flex-col lg:gap-[18px] lg:text-left lg:text-[14px]">
            {STEPS.map((s, i) => (
              <li key={s.title} className="lg:flex lg:gap-4">
                <span
                  className="script block text-[30px] leading-[0.8] lg:w-[30px] lg:text-[38px]"
                  aria-hidden
                >
                  {i + 1}
                </span>
                <span className="lg:hidden">{s.short}</span>
                <span className="hidden lg:block">
                  <span className="block text-[16px] font-medium">{s.title}</span>
                  <span className="muted">{s.sub}</span>
                </span>
              </li>
            ))}
          </ol>
          <div className="mt-[18px] flex flex-col gap-3 lg:mt-[34px] lg:flex-row">
            <Link
              href={content.primary.href}
              className={buttonClass({ fullWidth: true, className: 'lg:w-auto' })}
            >
              {content.primary.label}
            </Link>
            {content.secondary ? (
              <Link
                href={content.secondary.href}
                className={buttonClass({ variant: 'line', className: 'hidden lg:inline-flex' })}
              >
                {content.secondary.label}
              </Link>
            ) : null}
          </div>
        </div>
      </div>
    </HeartsBand>
  );
}
