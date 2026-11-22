import Link from 'next/link';
import { Placeholder } from '@/components/brand/Placeholder';
import { buttonClass } from '@/components/ui/Button';
import { storeConfig, whatsappUrl } from '@/lib/config';

/**
 * "make it hers" (personalisation) and, once the owner adds the address, the "come say hi"
 * store card. Without an address the store card is not shown (rule 8).
 */
export function Customisation() {
  const store = storeConfig.store;
  const wa = whatsappUrl();
  return (
    <section
      aria-label="Personalisation"
      className={`reveal page-x grid gap-3 pt-9 lg:gap-6 lg:pt-24 ${store.address ? 'lg:grid-cols-2' : ''}`}
    >
      <div className="flex items-center gap-4 rounded-[22px] bg-blush p-6 lg:grid lg:grid-cols-[1fr_190px] lg:gap-6 lg:rounded-[24px] lg:p-11">
        <div className="flex-1">
          <div className="eyebrow text-[11px] lg:text-[12px]">customisation ✨</div>
          <h2 className="mt-1 mb-0 text-[26px] leading-[1.05] font-light tracking-[0.05em] text-cocoa lg:mt-2 lg:text-[40px]">
            make it <span className="script text-[36px] lg:text-[52px]">hers</span>
          </h2>
          <p className="muted mt-2 mb-0 hidden text-[15px] leading-[1.6] lg:mb-4 lg:block">
            Her name on a tumbler, an initial charm. Preview it live before you order.
          </p>
          <Link
            href="/shop?style=personalised"
            className={buttonClass({ size: 'sm', className: 'mt-2 hidden lg:inline-flex' })}
          >
            personalise a gift
          </Link>
          <Link href="/shop?style=personalised" className="text-[13px] underline lg:hidden">
            personalised gifts →
          </Link>
        </div>
        <div className="relative h-[120px] w-24 overflow-hidden rounded-[48px_48px_10px_10px] lg:h-[240px] lg:w-auto lg:rounded-[95px_95px_14px_14px]">
          <Placeholder tone="t2" className="absolute inset-0" />
          <span
            aria-hidden
            className="script absolute inset-x-0 top-[46%] text-center text-[22px] text-rose lg:text-[40px]"
          >
            ananya
          </span>
        </div>
      </div>

      {store.address ? (
        <div className="grid items-center gap-6 rounded-[22px] bg-ink p-6 text-paper lg:grid-cols-[1fr_200px] lg:rounded-[24px] lg:p-11">
          <div>
            <div className="text-[11px] tracking-[0.24em] text-petal lg:text-[12px]">visit us</div>
            <h2 className="mt-1 mb-0 text-[26px] leading-[1.05] font-light tracking-[0.05em] lg:mt-2 lg:text-[40px]">
              come say <span className="script text-[36px] text-petal lg:text-[52px]">hi</span>
            </h2>
            <p className="my-2 text-[14px] leading-[1.6] text-petal lg:text-[15px]">
              {store.address}
              {store.hours ? ` · ${store.hours}` : ''}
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
            <Placeholder tone="dark" className="absolute inset-0" label="storefront photo" />
          </div>
        </div>
      ) : null}
    </section>
  );
}
