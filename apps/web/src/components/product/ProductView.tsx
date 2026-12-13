'use client';

import {
  LOW_STOCK_THRESHOLD,
  MAX_LINE_QUANTITY,
  formatINR,
  percentOff,
  type PersonalisationFont,
  type ProductDetail,
  type StorefrontSettings,
} from '@bb/shared';
import { Check, Minus, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useId, useRef, useState } from 'react';
import { Accordion } from '@/components/ui/Accordion';
import { Checkbox } from '@/components/ui/Checkbox';
import { useCartStore } from '@/lib/cart';
import { cn } from '@/lib/cn';
import { useContent } from '@/components/content/ContentProvider';
import { splitScript } from '@/lib/format';
import { useUiStore } from '@/lib/ui';
import { toggleWishlist } from '@/lib/session';
import { useWishlistStore } from '@/lib/wishlist';
import { DeliveryCheck } from './DeliveryCheck';
import { FONT_FAMILY, Gallery } from './Gallery';
import { WishlistButton } from './WishlistButton';
import { isLive } from '@/lib/routes';
import { track } from '@/lib/analytics';
import { addToBag as bagAdd } from '@/lib/bag-actions';

const FONT_LABEL: Record<PersonalisationFont, string> = {
  script: 'script',
  clean: 'clean',
  cute: 'cute',
};
const ADDED_MS = 1600;

export interface ProductViewProps {
  product: ProductDetail;
  settings: StorefrontSettings;
}

/**
 * Product detail: gallery + buy box. Holds the shared state (variant, personalisation,
 * quantity) so the photo previews the chosen colour and name.
 */
export function ProductView({ product, settings }: ProductViewProps) {
  const { productLines, store, published } = useContent();
  const router = useRouter();
  const ids = useId();
  const giftWrap = useCartStore((s) => s.giftWrap);
  const setGiftWrap = useCartStore((s) => s.setGiftWrap);
  const hydrated = useUiStore((s) => s.hydrated);
  const wished = useWishlistStore((s) => s.productIds.includes(product.id));

  const firstInStock = product.variants.find((v) => v.stock > 0) ?? product.variants[0];
  const [variantId, setVariantId] = useState(firstInStock?.id ?? '');
  const [shaking, setShaking] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const pz = product.personalisation;
  const [name, setName] = useState('');
  const [font, setFont] = useState<PersonalisationFont>(pz?.fonts[0] ?? 'script');
  const [nameError, setNameError] = useState<string | null>(null);
  const [added, setAdded] = useState(false);
  const addedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const mainCta = useRef<HTMLDivElement>(null);
  const [ctaVisible, setCtaVisible] = useState(true);

  const variant = product.variants.find((v) => v.id === variantId) ?? firstInStock;
  const stock = variant?.stock ?? 0;
  const soldOut = stock <= 0;
  const maxQty = Math.max(1, Math.min(MAX_LINE_QUANTITY, stock));
  const quantity = Math.min(qty, maxQty);
  const price = variant?.price ?? product.price;
  const mrp = variant?.mrp ?? product.mrp;
  const off = percentOff(price, mrp);
  const total = price * quantity;
  const title = splitScript(product.name);
  const hasSwatches = product.variants.some((v) => v.swatchHex);
  const showPicker = product.variants.length > 1;

  useEffect(
    () => () => {
      if (addedTimer.current) clearTimeout(addedTimer.current);
    },
    [],
  );

  // Mobile sticky bar appears once the main add-to-bag button scrolls out of view.
  useEffect(() => {
    const el = mainCta.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => {
      setCtaVisible(entry?.isIntersecting ?? true);
    });
    io.observe(el);
    return () => {
      io.disconnect();
    };
  }, []);

  /** Validates personalisation; returns false (and focuses the field) when it's missing. */
  const ready = (): boolean => {
    if (!variant || soldOut) return false;
    if (pz && !name.trim()) {
      setNameError(`Add ${pz.label.replace(/^add /, '')} to print.`);
      nameInput.current?.focus();
      return false;
    }
    return true;
  };

  // Analytics: one view_item per product page.
  useEffect(() => {
    track({
      name: 'view_item',
      value: product.price,
      items: [
        {
          item_id: product.id,
          item_name: product.name,
          price: product.price / 100,
          quantity: 1,
          item_category: product.category.slug,
        },
      ],
    });
  }, [product.id, product.name, product.price, product.category.slug]);

  const addToBag = (from: HTMLElement | null, openDrawer = true): boolean => {
    if (!ready() || !variant) return false;
    bagAdd(
      {
        variantId: variant.id,
        productId: product.id,
        name: product.name,
        variantName: variant.name,
        price,
        quantity,
        category: product.category.slug,
        ...(pz ? { personalisation: { text: name.trim(), font } } : {}),
      },
      {
        from,
        image: product.images[variant.imageIndex ?? 0] ?? product.images[0] ?? null,
        openDrawer,
      },
    );
    setAdded(true);
    if (addedTimer.current) clearTimeout(addedTimer.current);
    addedTimer.current = setTimeout(() => {
      setAdded(false);
    }, ADDED_MS);
    return true;
  };

  const shippingLine =
    settings.freeShippingThreshold > 0
      ? `free shipping above ${formatINR(settings.freeShippingThreshold)}`
      : 'free shipping';
  const offers = [
    settings.onlinePaymentsEnabled && settings.prepaidDiscount > 0
      ? `pay online and save ${formatINR(settings.prepaidDiscount)}`
      : null,
    settings.welcomeOffer
      ? `code ${settings.welcomeOffer.code} for ${formatINR(settings.welcomeOffer.discount)} off your first order`
      : null,
  ].filter(Boolean);

  const shippingCopy = [
    settings.freeShippingThreshold > 0
      ? `Free shipping on orders above ${formatINR(settings.freeShippingThreshold)}; ${formatINR(settings.shippingFee)} below that.`
      : 'Free shipping on every order.',
    settings.onlinePaymentsEnabled && settings.prepaidDiscount > 0
      ? `Pay online and save ${formatINR(settings.prepaidDiscount)}.`
      : null,
    settings.codEnabled
      ? `Cash on delivery on eligible pincodes${settings.codFee > 0 ? ` (${formatINR(settings.codFee)} fee)` : ''}; check yours above.`
      : null,
    pz ? productLines.personalisedReturns : null,
  ].filter(Boolean);

  const addLabel = soldOut ? 'sold out' : added ? '✓ added' : `add to bag · ${formatINR(total)}`;

  const stepper = (size: 'md' | 'sm') => (
    <div
      className={cn(
        'flex items-center rounded-pill border border-ink',
        size === 'md' ? 'h-[52px] px-1.5' : 'h-[50px]',
      )}
      role="group"
      aria-label="Quantity"
    >
      <button
        type="button"
        className="ico tap-44 size-[38px]"
        aria-label="Decrease quantity"
        disabled={quantity <= 1}
        onClick={() => {
          setQty(Math.max(1, quantity - 1));
        }}
      >
        <Minus aria-hidden size={16} strokeWidth={1.8} />
      </button>
      <span key={quantity} className="pop w-[26px] text-center font-semibold" aria-live="polite">
        {quantity}
      </span>
      <button
        type="button"
        className="ico tap-44 size-[38px]"
        aria-label="Increase quantity"
        disabled={quantity >= maxQty || soldOut}
        onClick={() => {
          setQty(Math.min(maxQty, quantity + 1));
        }}
      >
        <Plus aria-hidden size={16} strokeWidth={1.8} />
      </button>
    </div>
  );

  return (
    <section
      className="page-x grid grid-cols-[minmax(0,1fr)] items-start gap-5 pt-0 lg:grid-cols-[minmax(0,560px)_minmax(0,600px)] lg:justify-center lg:gap-16 lg:pt-5"
      aria-labelledby="product-title"
    >
      <Gallery
        name={product.name}
        images={product.images}
        alts={product.imageAlts}
        videos={product.videos}
        activeImage={variant?.imageIndex ?? 0}
        tint={variant?.swatchHex ?? null}
        preview={pz ? { text: name.trim(), font } : null}
        customisable={Boolean(pz)}
      />

      <div className="flex flex-col gap-[18px] lg:gap-[22px]">
        <div>
          <div className="eyebrow text-[11px] lg:text-[12px]">
            {product.brand ? `${product.brand} · ` : ''}
            {product.category.name}
            {pz ? ' · customisation' : ''}
          </div>
          <h1
            id="product-title"
            className="mt-1.5 mb-0 text-[28px] leading-[1.12] font-light tracking-[0.04em] text-cocoa lg:mt-2.5 lg:text-[42px] lg:leading-[1.08]"
          >
            {title.plain}
            <span className="script text-[36px] lg:text-[50px]">{title.script}</span>
          </h1>
          {product.shortDescription ? (
            <p className="mt-2 mb-0 text-[15px] leading-[1.55] text-cocoa-700 lg:text-[16px]">
              {product.shortDescription}
            </p>
          ) : null}
          {product.rating ? (
            <a
              href="#reviews"
              className="mt-2 flex items-center gap-2.5 text-[13px] lg:mt-3 lg:text-[14px]"
            >
              <span aria-hidden>★★★★★</span>
              <b className="font-semibold">{product.rating.average.toFixed(1)}</b>
              <span className="muted underline">{product.rating.count} reviews</span>
            </a>
          ) : null}
          <div className="mt-2.5 flex items-baseline gap-2.5 lg:mt-3.5 lg:gap-3" aria-live="polite">
            <span className="price text-[26px] lg:text-[30px]">{formatINR(price)}</span>
            {off > 0 ? (
              <>
                <span className="mrp text-[15px] lg:text-[16px]">
                  <span className="sr-only">MRP </span>
                  {formatINR(mrp)}
                </span>
                <span className="off lg:text-[15px]">{off}% off</span>
              </>
            ) : null}
          </div>
          <div className="muted mt-1 text-[12px] lg:text-[13px]">
            inclusive of all taxes · {shippingLine}
          </div>
        </div>

        {offers.length ? (
          <div className="rounded-[14px] bg-blush px-4 py-3 text-[14px]">{offers.join(' · ')}</div>
        ) : null}

        {showPicker ? (
          <fieldset className="m-0 border-0 p-0">
            <legend className="text-[14px]">
              <span className="muted">{hasSwatches ? 'colour' : 'option'}:</span>{' '}
              <b className="font-medium">{variant?.name}</b>
            </legend>
            <div
              role="radiogroup"
              aria-label={hasSwatches ? 'Colour' : 'Option'}
              className="mt-2.5 flex flex-wrap gap-3"
            >
              {product.variants.map((v) => {
                const on = v.id === variant?.id;
                const out = v.stock <= 0;
                const pick = () => {
                  if (out) {
                    setShaking(v.id);
                    setTimeout(() => {
                      setShaking(null);
                    }, 320);
                    return;
                  }
                  setVariantId(v.id);
                  setQty(1);
                };
                return hasSwatches && v.swatchHex ? (
                  <button
                    key={v.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-disabled={out || undefined}
                    aria-label={`${v.name}${out ? ', sold out' : ''}`}
                    onClick={pick}
                    className={cn(
                      'relative size-11 rounded-full border-0 transition-shadow duration-200 lg:size-[46px]',
                      shaking === v.id && 'shake',
                      out &&
                        'opacity-50 after:absolute after:inset-x-1 after:top-1/2 after:h-px after:-rotate-45 after:bg-ink after:content-[""]',
                    )}
                    style={{
                      background: v.swatchHex,
                      boxShadow: on
                        ? '0 0 0 3px var(--color-paper), 0 0 0 4.5px var(--color-ink)'
                        : 'inset 0 0 0 1px rgba(74,46,36,.15)',
                    }}
                  />
                ) : (
                  <button
                    key={v.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-disabled={out || undefined}
                    onClick={pick}
                    className={cn(
                      'chip',
                      on && 'on',
                      out && 'line-through opacity-50',
                      shaking === v.id && 'shake',
                    )}
                  >
                    {v.name}
                    {out ? <span className="sr-only">, sold out</span> : null}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ) : null}

        {pz ? (
          <div className="flex flex-col gap-2.5 rounded-[18px] border border-rosegold p-4 lg:gap-3 lg:p-[18px]">
            <div className="flex items-baseline justify-between">
              <label htmlFor={`${ids}-name`} className="text-[15px] font-medium">
                {pz.label} ✨
              </label>
              <span className="muted text-[12px]" aria-live="polite">
                {name.length} / {pz.maxLength} · free
              </span>
            </div>
            <input
              ref={nameInput}
              id={`${ids}-name`}
              className="input text-[16px]"
              maxLength={pz.maxLength}
              autoComplete="off"
              placeholder={pz.maxLength <= 2 ? 'e.g. A' : 'e.g. ananya'}
              value={name}
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameError ? `${ids}-name-error` : undefined}
              onChange={(e) => {
                setName(e.target.value.slice(0, pz.maxLength));
                setNameError(null);
              }}
            />
            {nameError ? (
              <span id={`${ids}-name-error`} className="field-error mt-0" role="alert">
                {nameError}
              </span>
            ) : null}
            {pz.fonts.length > 1 ? (
              <div role="radiogroup" aria-label="Font" className="flex gap-2">
                {pz.fonts.map((f) => (
                  <button
                    key={f}
                    type="button"
                    role="radio"
                    aria-checked={font === f}
                    onClick={() => {
                      setFont(f);
                    }}
                    className={cn('chip flex-1 justify-center lg:flex-none', font === f && 'on')}
                    style={{ fontFamily: FONT_FAMILY[f], fontSize: f === 'clean' ? 15 : 20 }}
                  >
                    {FONT_LABEL[f]}
                  </button>
                ))}
              </div>
            ) : null}
            {productLines.personalisedReturns ? (
              <div className="muted text-[12px]">{productLines.personalisedReturns}</div>
            ) : null}
          </div>
        ) : null}

        {!soldOut && stock <= LOW_STOCK_THRESHOLD ? (
          <div className="flex items-center gap-2 text-[13px] lg:text-[14px]">
            <span aria-hidden className="size-2 rounded-full bg-heart" />
            <b className="font-medium">
              only {stock} left{showPicker && variant ? ` in ${variant.name}` : ''}
            </b>
            {store.dispatchPromise ? (
              <span className="muted">· {store.dispatchPromise}</span>
            ) : null}
          </div>
        ) : null}
        {soldOut ? (
          <div className="text-[14px] font-medium text-rose">
            sold out{showPicker ? ' in this option' : ''}
          </div>
        ) : null}

        <div ref={mainCta} className="flex flex-col gap-3">
          <div className="flex gap-3">
            {stepper('md')}
            <button
              type="button"
              disabled={soldOut}
              onClick={(e) => {
                addToBag(e.currentTarget);
              }}
              className={cn(
                'btn btn-dark min-w-0 flex-1 px-4 whitespace-nowrap',
                added && 'border-sage bg-sage hover:bg-sage',
              )}
            >
              {added ? <Check aria-hidden size={18} strokeWidth={2} /> : null}
              {soldOut || added ? (
                addLabel.replace('✓ ', '')
              ) : (
                <>
                  add to bag
                  {/* The price is printed just above; very narrow phones drop it here. */}
                  <span className="max-[359px]:sr-only"> · {formatINR(total)}</span>
                </>
              )}
            </button>
            <WishlistButton
              variant="plain"
              productName={product.name}
              active={hydrated && wished}
              onToggle={() => {
                void toggleWishlist(product.id);
              }}
            />
          </div>
          {/* "buy now" appears with checkout itself (Phase 4). */}
          {!soldOut && isLive('/checkout') ? (
            <button
              type="button"
              className="btn btn-rose"
              onClick={() => {
                if (addToBag(null, false)) router.push('/checkout');
              }}
            >
              buy now{settings.onlinePaymentsEnabled ? ' with UPI' : ''} · {formatINR(total)}
            </button>
          ) : null}
        </div>

        <div className="rounded-[16px] border border-dashed border-rosegold px-4 py-3.5">
          <Checkbox
            checked={hydrated && giftWrap}
            onCheckedChange={setGiftWrap}
            label={
              <b className="font-medium">
                make it a gift
                {settings.giftWrapFee > 0 ? ` · ${formatINR(settings.giftWrapFee)}` : ''}
              </b>
            }
            description="blush box, satin ribbon and a handwritten note"
          />
        </div>

        <DeliveryCheck value={total} />

        <Accordion
          defaultOpen="description"
          items={[
            ...(product.description
              ? [
                  {
                    id: 'description',
                    title: 'description',
                    content: <p className="m-0">{product.description}</p>,
                  },
                ]
              : []),
            ...(product.details
              ? [
                  {
                    id: 'details',
                    title: 'details & care',
                    content: <p className="m-0">{product.details}</p>,
                  },
                ]
              : []),
            ...(product.specs.length
              ? [
                  {
                    id: 'specs',
                    title: 'specifications',
                    content: (
                      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
                        {product.specs.map((s, i) => (
                          <Fragment key={`${s.label}-${String(i)}`}>
                            <dt className="text-cocoa-700">{s.label}</dt>
                            <dd className="m-0">{s.value}</dd>
                          </Fragment>
                        ))}
                      </dl>
                    ),
                  },
                ]
              : []),
            {
              id: 'shipping',
              title: 'shipping & returns',
              content: (
                <p className="m-0">
                  {shippingCopy.join(' ')}
                  {isLive('/policies/returns', published) ? (
                    <>
                      {' '}
                      <Link href="/policies/returns" className="text-rose underline">
                        read the returns policy
                      </Link>
                    </>
                  ) : null}
                </p>
              ),
            },
          ]}
        />
      </div>

      {/* Mobile sticky add-to-bag once the main button has scrolled away. */}
      <div
        className={cn(
          'fixed inset-x-0 bottom-[var(--tabbar-h)] z-30 flex items-center gap-2.5 border-t border-line bg-[rgba(255,246,244,0.97)] px-4 pt-3 pb-4 transition-transform duration-300 lg:hidden',
          ctaVisible
            ? 'pointer-events-none translate-y-[calc(100%+var(--tabbar-h))]'
            : 'translate-y-0',
        )}
        aria-hidden={ctaVisible}
        inert={ctaVisible}
      >
        {stepper('sm')}
        <button
          type="button"
          disabled={soldOut}
          className={cn(
            'btn btn-dark h-[50px] flex-1 px-0',
            added && 'border-sage bg-sage hover:bg-sage',
          )}
          onClick={(e) => {
            addToBag(e.currentTarget);
          }}
        >
          {addLabel}
        </button>
      </div>
    </section>
  );
}
