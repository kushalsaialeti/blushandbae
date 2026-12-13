import type { SectionProps, StoreContent } from '@bb/shared';
import Image from '@/components/ui/Image';
import Link from 'next/link';
import { Placeholder } from '@/components/brand/Placeholder';
import { buttonClass } from '@/components/ui/Button';
import { whatsappUrl } from '@/lib/site-content';

/**
 * "make it hers" (personalisation) and, once the owner adds the address, the "come say hi"
 * store card. Without an address the store card is not shown (rule 8).
 */
export function Customisation({
  content,
  store,
}: {
  content: SectionProps<'customisation'>;
  store: StoreContent;
}) {
  const wa = whatsappUrl(store);
  const address = store.storeAddress;
  return (
    <section
      aria-label="Personalisation"
      className={`reveal page-x grid gap-3 pt-9 lg:gap-6 lg:pt-24 ${address ? 'lg:grid-cols-2' : ''}`}
    >
      <div className="flex items-center gap-4 rounded-[22px] bg-blush p-6 lg:grid lg:grid-cols-[1fr_190px] lg:gap-6 lg:rounded-[24px] lg:p-11">
        <div className="flex-1">
          {content.eyebrow ? (
            <div className="eyebrow text-[11px] lg:text-[12px]">{content.eyebrow}</div>
          ) : null}
          <h2 className="mt-1 mb-0 text-[26px] leading-[1.05] font-light tracking-[0.05em] text-cocoa lg:mt-2 lg:text-[40px]">
            {content.heading.before ? `${content.heading.before} ` : null}
            <span className="script text-[36px] lg:text-[52px]">{content.heading.script}</span>
            {content.heading.after ? ` ${content.heading.after}` : null}
          </h2>
          {content.body ? (
            <p className="muted mt-2 mb-0 hidden text-[15px] leading-[1.6] lg:mb-4 lg:block">
              {content.body}
            </p>
          ) : null}
          <Link
            href={content.cta.href}
            className={buttonClass({ size: 'sm', className: 'mt-2 hidden lg:inline-flex' })}
          >
            {content.cta.label}
          </Link>
          <Link href={content.cta.href} className="tap-44 text-[13px] underline lg:hidden">
            {content.cta.label} →
          </Link>
        </div>
        <div className="relative h-[120px] w-24 overflow-hidden rounded-[48px_48px_10px_10px] lg:h-[240px] lg:w-auto lg:rounded-[95px_95px_14px_14px]">
          {content.image ? (
            <Image
              src={content.image}
              alt=""
              fill
              sizes="(min-width: 1024px) 190px, 96px"
              className="object-cover"
            />
          ) : (
            <>
              <Placeholder tone="t2" className="absolute inset-0" />
              {content.sampleName ? (
                <span
                  aria-hidden
                  className="script absolute inset-x-0 top-[46%] text-center text-[22px] text-rose lg:text-[40px]"
                >
                  {content.sampleName}
                </span>
              ) : null}
            </>
          )}
        </div>
      </div>

      {address ? (
        <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-6 rounded-[22px] bg-ink p-6 text-paper lg:grid-cols-[1fr_200px] lg:rounded-[24px] lg:p-11">
          <div>
            {content.storeEyebrow ? (
              <div className="text-[11px] tracking-[0.24em] text-petal lg:text-[12px]">
                {content.storeEyebrow}
              </div>
            ) : null}
            <h2 className="mt-1 mb-0 text-[26px] leading-[1.05] font-light tracking-[0.05em] lg:mt-2 lg:text-[40px]">
              {content.storeHeading.before ? `${content.storeHeading.before} ` : null}
              <span className="script text-[36px] text-petal lg:text-[52px]">
                {content.storeHeading.script}
              </span>
              {content.storeHeading.after ? ` ${content.storeHeading.after}` : null}
            </h2>
            <p className="my-2 text-[14px] leading-[1.6] text-petal lg:text-[15px]">
              {address}
              {store.storeHours ? ` · ${store.storeHours}` : ''}
            </p>
            <div className="flex gap-2.5">
              {store.mapsUrl ? (
                <a
                  href={store.mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonClass({ variant: 'light', size: 'sm' })}
                >
                  get directions<span className="sr-only"> (opens in a new tab)</span>
                </a>
              ) : null}
              {wa ? (
                <a
                  href={wa}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonClass({ variant: 'outline-light', size: 'sm' })}
                >
                  whatsapp us<span className="sr-only"> (opens in a new tab)</span>
                </a>
              ) : null}
            </div>
          </div>
          <div className="relative hidden h-[240px] overflow-hidden rounded-[14px] lg:block">
            {content.storeImage ? (
              <Image
                src={content.storeImage}
                alt="the blush & bae store"
                fill
                sizes="200px"
                className="object-cover"
              />
            ) : (
              <Placeholder tone="dark" className="absolute inset-0" label="storefront photo" />
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
