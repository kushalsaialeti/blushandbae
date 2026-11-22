import { formatINR, type ProductSummary } from '@bb/shared';
import { Gift } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { HeartsBand } from '@/components/brand/HeartsBand';
import { Placeholder, toneFor } from '@/components/brand/Placeholder';
import { buttonClass } from '@/components/ui/Button';
import { storeConfig } from '@/lib/config';
import { isLive } from '@/lib/routes';

/**
 * Hero on blush with the hearts pattern: staggered headline, the brand illustration floating,
 * two product chips and a handwritten drop note. Mobile stacks the illustration on top.
 */
export function Hero({ featured }: { featured: readonly ProductSummary[] }) {
  const trust = [
    storeConfig.dispatchPromise,
    storeConfig.store.address ? 'visit our store' : null,
  ].filter((t): t is string => Boolean(t));
  const chips = featured.slice(0, 2);
  return (
    <HeartsBand className="relative overflow-hidden" aria-labelledby="hero-title">
      <div className="page-x grid items-center gap-4 pt-[26px] pb-[30px] lg:min-h-[700px] lg:grid-cols-2 lg:gap-10 lg:pt-14 lg:pb-[72px]">
        <div className="order-2 lg:order-1">
          <div className="eyebrow rise d1 text-[11px] lg:text-[12px]">♡ for her, always</div>
          <h1
            id="hero-title"
            className="mt-2 mb-0 leading-[0.98] font-light tracking-[0.05em] text-cocoa lg:mt-[22px]"
          >
            <span className="rise d2 block text-[48px] lg:text-[92px]">
              everything<span className="lg:hidden"> she</span>
            </span>
            <span className="rise d3 block text-[48px] lg:text-[92px]">
              <span className="hidden lg:inline">she </span>
              <span className="script text-[72px] leading-[0.9] tracking-normal lg:text-[120px] lg:leading-[0.6]">
                loves
              </span>
            </span>
            <span className="rise d4 mt-1 block text-[22px] tracking-[0.1em] text-cocoa-700 lg:mt-3.5 lg:text-[44px]">
              all in one place
            </span>
          </h1>
          <p className="muted rise d4 mt-[26px] mb-0 hidden max-w-[470px] text-[18px] leading-[1.65] lg:block">
            Jewellery, handbags, watches, tumblers and cute gifts, picked for the girls who notice
            the little things. Packed by hand, with love.
          </p>
          <div className="rise d5 mt-5 flex gap-2.5 lg:mt-[34px] lg:gap-3">
            <Link
              href="/shop?sort=newest"
              className={buttonClass({ className: 'flex-1 px-0 lg:flex-none lg:px-[30px]' })}
            >
              shop new in
            </Link>
            {isLive('/gifting/build') ? (
              <Link
                href="/gifting/build"
                className={buttonClass({
                  variant: 'line',
                  className: 'flex-1 px-0 lg:flex-none lg:px-[30px]',
                })}
              >
                <Gift aria-hidden size={18} strokeWidth={1.5} className="hidden lg:block" />
                <span className="lg:hidden">gift box</span>
                <span className="hidden lg:inline">build a gift box</span>
              </Link>
            ) : null}
          </div>
          {trust.length ? (
            <ul className="muted rise d5 mt-11 mb-0 hidden list-none gap-[26px] p-0 text-[14px] lg:flex">
              {trust.map((t) => (
                <li key={t}>♡ {t}</li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="relative order-1 h-[330px] lg:order-2 lg:h-[600px]">
          <div
            aria-hidden
            className="absolute inset-x-5 top-2.5 bottom-0 rounded-full bg-paper/70 lg:inset-x-10 lg:inset-y-[30px]"
          />
          <Image
            src="/brand/illustration.png"
            alt="blush & bae illustration: a girl holding pink flowers"
            width={900}
            height={803}
            priority
            sizes="(min-width: 1024px) 560px, 340px"
            className="float absolute top-2.5 left-1/2 w-[340px] -translate-x-1/2 lg:top-1/2 lg:w-[560px] lg:-translate-y-[45%]"
          />
          {chips.map((p, i) => (
            <Link
              key={p.id}
              href={`/products/${p.slug}`}
              className={`rise float absolute hidden items-center gap-2.5 rounded-[16px] bg-paper py-2.5 pr-3.5 pl-2.5 shadow-[var(--shadow-float)] lg:flex ${
                i === 0 ? 'top-[70px] left-0 d4' : 'top-[250px] right-0 d5'
              }`}
              style={{
                ['--r' as string]: i === 0 ? '-4deg' : '3deg',
                animationDelay: i === 0 ? '0.6s' : '0.8s',
              }}
            >
              {p.images[0] ? (
                <Image
                  src={p.images[0]}
                  alt=""
                  width={46}
                  height={46}
                  className="size-[46px] rounded-[12px] object-cover"
                />
              ) : (
                <Placeholder tone={toneFor(p.id)} className="size-[46px] rounded-[12px]" />
              )}
              <span className="text-[13px] leading-[1.3]">
                {p.name.toLowerCase()}
                <br />
                <b className="price">{formatINR(p.price)}</b>
              </span>
            </Link>
          ))}
          {storeConfig.dropSchedule ? (
            <div className="rise d5 absolute top-[30px] right-0 rotate-[4deg] rounded-pill bg-deeprose-band px-3 py-1.5 text-paper lg:top-auto lg:right-auto lg:bottom-[30px] lg:left-[70px] lg:-rotate-3 lg:px-[18px] lg:py-2.5">
              <span className="hand text-[18px] lg:text-[22px]">
                new drop {storeConfig.dropSchedule} ♡
              </span>
            </div>
          ) : null}
        </div>
      </div>
    </HeartsBand>
  );
}
