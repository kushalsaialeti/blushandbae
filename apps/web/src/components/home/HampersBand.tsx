import { formatINR, type SectionProps, type ProductSummary } from '@bb/shared';
import Image from '@/components/ui/Image';
import Link from 'next/link';
import { Placeholder } from '@/components/brand/Placeholder';
import { buttonClass } from '@/components/ui/Button';

/** Deep rose band: "chocolate bouquets, teddy hampers & little surprises" with three hamper arches. */
export function HampersBand({
  content,
  hampers,
}: {
  content: SectionProps<'hampers'>;
  hampers: readonly ProductSummary[];
}) {
  if (hampers.length === 0) return null;
  return (
    <section
      aria-labelledby="hampers-title"
      className="reveal mt-11 bg-deeprose-band text-paper lg:mt-24"
    >
      <div className="page-x grid grid-cols-[minmax(0,1fr)] items-center gap-[18px] py-[34px] lg:grid-cols-[5fr_7fr] lg:gap-14 lg:py-20">
        <div>
          {content.eyebrow ? (
            <div className="text-[11px] tracking-[0.24em] lg:text-[12px]">{content.eyebrow}</div>
          ) : null}
          <h2
            id="hampers-title"
            className="mt-2 mb-0 text-[32px] leading-[1.08] font-light tracking-[0.05em] lg:mt-2.5 lg:text-[56px] lg:leading-[1.04]"
          >
            {content.heading.before ? `${content.heading.before} ` : null}
            <span className="script text-[44px] text-blush-ink lg:text-[70px]">
              {content.heading.script}
            </span>
            {content.heading.after ? ` ${content.heading.after}` : null}
          </h2>
          {content.body ? (
            <p className="mt-5 mb-0 hidden max-w-[440px] text-[16px] leading-[1.65] lg:block">
              {content.body}
            </p>
          ) : null}
          <div className="mt-[30px] hidden gap-3 lg:flex">
            <Link href={content.primary.href} className={buttonClass({ variant: 'light' })}>
              {content.primary.label}
            </Link>
            {content.secondary ? (
              <Link
                href={content.secondary.href}
                className={buttonClass({ variant: 'outline-light' })}
              >
                {content.secondary.label}
              </Link>
            ) : null}
          </div>
        </div>
        <ul className="no-scrollbar m-0 flex list-none gap-3 overflow-x-auto p-0 lg:grid lg:grid-cols-3 lg:gap-4 lg:overflow-visible">
          {hampers.slice(0, 3).map((h, i) => (
            <li
              key={h.id}
              className={`w-[150px] shrink-0 lg:w-auto ${i === 1 ? 'lg:translate-y-8' : ''}`}
            >
              <Link href={`/products/${h.slug}`} className="block text-paper">
                <span className="relative block aspect-[3/4] overflow-hidden rounded-[999px_999px_10px_10px] lg:rounded-[999px_999px_12px_12px]">
                  {h.images[0] ? (
                    <Image
                      src={h.images[0]}
                      alt=""
                      fill
                      sizes="(min-width: 1024px) 20vw, 150px"
                      className="object-cover"
                    />
                  ) : (
                    <Placeholder tone="t2" className="absolute inset-0" />
                  )}
                </span>
                <span className="mt-2 block text-[13px] lg:mt-3 lg:text-[15px]">{h.name}</span>
                <span className="price block text-[14px] lg:text-[15px]">{formatINR(h.price)}</span>
              </Link>
            </li>
          ))}
        </ul>
        <Link
          href={content.primary.href}
          className={buttonClass({ variant: 'light', fullWidth: true, className: 'lg:hidden' })}
        >
          {content.primary.label}
        </Link>
      </div>
    </section>
  );
}
