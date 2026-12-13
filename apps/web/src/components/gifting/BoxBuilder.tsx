'use client';

import {
  formatINR,
  GIFT_ITEM_CATEGORIES,
  giftBoxPrice,
  type GiftItem,
  type GiftingConfig,
} from '@bb/shared';
import { Check, Plus } from 'lucide-react';
import Image from '@/components/ui/Image';
import { useRef, useState, type ReactNode } from 'react';
import { Placeholder, toneFor } from '@/components/brand/Placeholder';
import { ScriptWord } from '@/components/brand/ScriptWord';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input, Textarea } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Overlay';
import { track } from '@/lib/analytics';
import { useCartStore } from '@/lib/cart';
import { cn } from '@/lib/cn';
import { NOTE_MAX, useGiftBoxStore, type BuilderStep } from '@/lib/giftbox';
import { useUiStore } from '@/lib/ui';
import { BoxPreview, nudgeLine, type FlyFrom } from './BoxPreview';

const STEP_TITLES: Record<BuilderStep, string> = {
  1: 'pick a box',
  2: 'fill it',
  3: 'wrap & note',
  4: 'review',
};

function StepHeading({
  before,
  script,
  after,
}: {
  before: string;
  script: string;
  after?: string;
}) {
  return (
    <h2 className="h2 m-0">
      {before} <ScriptWord>{script}</ScriptWord>
      {after ? ` ${after}` : null}
    </h2>
  );
}

/** A chip-shaped native radio (ribbons). */
function RadioChip({
  name,
  checked,
  onSelect,
  children,
}: {
  name: string;
  checked: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <label className={cn('chip relative h-12 cursor-pointer gap-2', checked && 'on')}>
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onSelect}
        className="absolute inset-0 m-0 size-full cursor-pointer appearance-none rounded-pill opacity-0"
      />
      {children}
    </label>
  );
}

/** Build-your-own box (section 5.4): pick a box → fill it → wrap & note → review. */
export function BoxBuilder({ config }: { config: GiftingConfig }) {
  const draft = useGiftBoxStore();
  const addBox = useCartStore((s) => s.addBox);
  const openBag = useUiStore((s) => s.setBagOpen);
  const [category, setCategory] = useState<string>('all');
  const [sheet, setSheet] = useState(false);
  const flyFrom = useRef<FlyFrom | null>(null);

  const box = config.boxes.find((b) => b.id === draft.boxId) ?? null;
  const wrap = config.wraps.find((w) => w.id === draft.wrapId) ?? config.wraps[0] ?? null;
  const byId = new Map(config.items.map((i) => [i.variantId, i]));
  const items = draft.itemVariantIds.flatMap((id) => {
    const i = byId.get(id);
    return i ? [i] : [];
  });
  const cap = box?.capacity ?? 0;
  const full = box !== null && items.length >= cap;
  const price = box
    ? giftBoxPrice(
        { boxPrice: box.price, wrapPrice: wrap?.price ?? 0, itemPrices: items.map((i) => i.price) },
        config.tiers,
      )
    : null;
  const canAdd = box !== null && wrap !== null && items.length > 0;
  const reachable = (n: BuilderStep) => n === 1 || (n === 2 ? box !== null : canAdd);
  const step: BuilderStep = reachable(draft.step) ? draft.step : box ? 2 : 1;
  const go = (n: BuilderStep) => {
    if (reachable(n)) {
      draft.setStep(n);
      document.getElementById('builder-step')?.focus({ preventScroll: true });
    }
  };

  const add = () => {
    if (!box || !wrap || items.length === 0) return;
    addBox({
      boxId: box.id,
      wrapId: wrap.id,
      itemVariantIds: items.map((i) => i.variantId),
      noteTo: draft.noteTo.trim(),
      noteFrom: draft.noteFrom.trim(),
      noteMessage: draft.noteMessage.trim(),
      hidePrices: draft.hidePrices,
    });
    setSheet(false);
    track({
      name: 'add_to_cart',
      value: price?.total ?? 0,
      items: [
        {
          item_id: `box:${box.id}`,
          item_name: `${box.name} (built gift box)`,
          price: (price?.total ?? 0) / 100,
          quantity: 1,
          item_category: 'gift boxes',
        },
      ],
    });
    draft.reset();
    openBag(true);
  };

  const categories = GIFT_ITEM_CATEGORIES.filter((c) => config.items.some((i) => i.category === c));
  const shown = config.items.filter((i) => category === 'all' || i.category === category);

  const sub: Record<BuilderStep, string> = {
    1: box?.name ?? 'mini, classic or grand',
    2: box ? `${items.length} of ${cap} items` : 'pick a box first',
    3: wrap ? `${wrap.name} ribbon` : 'ribbon & note',
    4: price ? formatINR(price.total) : '',
  };

  const preview = (id: string) => (
    <BoxPreview
      id={id}
      box={box}
      wrap={wrap}
      items={items}
      price={price}
      note={{ to: draft.noteTo, from: draft.noteFrom, message: draft.noteMessage }}
      flyFrom={flyFrom}
      onRemove={draft.removeItem}
      canAdd={canAdd}
      onAdd={add}
    />
  );

  const toggle = (item: GiftItem, el: HTMLElement) => {
    if (!box) return;
    if (!draft.itemVariantIds.includes(item.variantId)) {
      const r = el.getBoundingClientRect();
      flyFrom.current = {
        variantId: item.variantId,
        x: r.left + r.width / 2,
        y: r.top + r.height / 2,
      };
    }
    draft.toggleItem(item.variantId, cap);
  };

  return (
    <div className="page-x grid grid-cols-[minmax(0,1fr)] items-start gap-8 pt-6 pb-44 lg:grid-cols-[220px_1fr_400px] lg:gap-9 lg:pt-8 lg:pb-24">
      <nav aria-label="Box steps" className="lg:sticky lg:top-28">
        <ol className="no-scrollbar m-0 flex list-none gap-1.5 overflow-x-auto p-0 lg:flex-col">
          {([1, 2, 3, 4] as const).map((n) => {
            const done = n < step && reachable(n);
            const on = n === step;
            return (
              <li key={n} className="shrink-0">
                <button
                  type="button"
                  disabled={!reachable(n)}
                  aria-current={on ? 'step' : undefined}
                  onClick={() => {
                    go(n);
                  }}
                  className={cn(
                    'flex min-h-11 w-full items-center gap-3 rounded-[16px] border-0 px-3.5 py-3 text-left text-ink transition-colors duration-200 disabled:opacity-50',
                    on ? 'bg-blush' : 'bg-transparent',
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      'flex size-[30px] shrink-0 items-center justify-center rounded-full text-[13px]',
                      on || done ? 'bg-ink text-paper' : 'bg-paper text-ink ring-1 ring-line',
                    )}
                  >
                    {done ? <Check size={14} strokeWidth={2.2} /> : n}
                  </span>
                  <span>
                    <span className="block text-[15px] font-medium">{STEP_TITLES[n]}</span>
                    <span className="hidden text-[12px] text-cocoa-700 lg:block">{sub[n]}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <section
        id="builder-step"
        tabIndex={-1}
        aria-label={`Step ${step} of 4: ${STEP_TITLES[step]}`}
        className="outline-none"
      >
        <div key={step} style={{ animation: 'slidein 0.32s var(--ease-out) both' }}>
          {step === 1 ? (
            <>
              <StepHeading before="pick a" script="box" />
              <p className="muted mt-2 mb-[22px]">
                Every box comes with tissue, a satin ribbon and a free handwritten note.
              </p>
              <div
                role="radiogroup"
                aria-label="Box size"
                className="grid grid-cols-[minmax(0,1fr)] gap-[18px] sm:grid-cols-3"
              >
                {config.boxes.map((b, i) => {
                  const on = b.id === draft.boxId;
                  return (
                    <label
                      key={b.id}
                      className={cn(
                        'relative cursor-pointer rounded-[22px] border-[1.5px] p-[18px] transition-colors duration-200',
                        on ? 'border-ink bg-blush' : 'border-line bg-paper',
                      )}
                    >
                      <input
                        type="radio"
                        name="box"
                        checked={on}
                        onChange={() => {
                          draft.chooseBox(b.id, b.capacity);
                        }}
                        className="absolute inset-0 z-[1] m-0 size-full cursor-pointer appearance-none rounded-[22px] opacity-0"
                      />
                      <span aria-hidden className="flex h-[150px] items-end justify-center">
                        <span
                          className="relative block rounded-[12px] border border-line bg-paper shadow-[0_16px_30px_-18px_rgba(143,79,85,.5)]"
                          style={{ width: `${64 + i * 14}%`, height: 70 + i * 27 }}
                        >
                          <span className="absolute -top-2 -bottom-2 left-1/2 -ml-1.5 w-3 bg-rosegold" />
                        </span>
                      </span>
                      <span className="mt-3.5 block text-[20px] tracking-[0.04em]">{b.name}</span>
                      <span className="text-[13px] text-cocoa-700">
                        {b.capacity} items · {formatINR(b.price)}
                      </span>
                    </label>
                  );
                })}
              </div>
              <Button
                variant="dark"
                className="mt-[26px]"
                disabled={!box}
                onClick={() => {
                  go(2);
                }}
              >
                next: fill it ♡
              </Button>
            </>
          ) : null}

          {step === 2 && box ? (
            <>
              <StepHeading before="fill it with her" script="favourites" />
              <p className="muted mt-2 mb-0" aria-live="polite">
                Tap to add.{' '}
                {full
                  ? 'Your box is full. Remove one to swap.'
                  : `${cap - items.length} ${cap - items.length === 1 ? 'slot' : 'slots'} left in your ${box.name}.`}
              </p>
              <div
                className="no-scrollbar mt-[18px] mb-[22px] flex gap-2 overflow-x-auto"
                role="group"
                aria-label="Item type"
              >
                {['all', ...categories].map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={category === c}
                    className={cn('chip shrink-0', category === c && 'on')}
                    onClick={() => {
                      setCategory(c);
                    }}
                  >
                    {c}
                  </button>
                ))}
              </div>
              <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 lg:gap-[18px]">
                {shown.map((item) => {
                  const inBox = draft.itemVariantIds.includes(item.variantId);
                  const soldOut = item.stock <= 0;
                  const disabled = soldOut || (full && !inBox);
                  return (
                    <li key={item.variantId}>
                      <button
                        type="button"
                        aria-pressed={inBox}
                        disabled={disabled}
                        onClick={(e) => {
                          toggle(item, e.currentTarget);
                        }}
                        className={cn(
                          'relative flex w-full flex-col rounded-[20px] border-[1.5px] bg-paper p-2.5 pb-3.5 text-left text-ink transition-[opacity,border-color] duration-200 disabled:cursor-not-allowed disabled:opacity-45',
                          inBox ? 'border-ink' : 'border-line',
                        )}
                      >
                        <span className="relative block aspect-square overflow-hidden rounded-[80px_80px_10px_10px]">
                          {item.image ? (
                            <Image
                              src={item.image}
                              alt=""
                              fill
                              sizes="(min-width: 1024px) 15vw, 45vw"
                              className="object-cover"
                            />
                          ) : (
                            <Placeholder
                              tone={toneFor(item.productId)}
                              className="absolute inset-0"
                            />
                          )}
                        </span>
                        <span
                          aria-hidden
                          className={cn(
                            'absolute top-[18px] right-[18px] flex size-8 items-center justify-center rounded-full transition-colors duration-200',
                            inBox ? 'bg-ink text-paper' : 'bg-paper text-ink',
                          )}
                        >
                          {inBox ? (
                            <Check size={16} strokeWidth={2.2} />
                          ) : (
                            <Plus size={16} strokeWidth={1.8} />
                          )}
                        </span>
                        <span className="mt-2.5 block text-[14px]">{item.name}</span>
                        {item.variantName !== 'default' ? (
                          <span className="text-[12px] text-cocoa-700">{item.variantName}</span>
                        ) : null}
                        <span className="price text-[14px]">
                          {soldOut ? 'sold out' : formatINR(item.price)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <Button
                variant="dark"
                className="mt-[26px]"
                disabled={items.length === 0}
                onClick={() => {
                  go(3);
                }}
              >
                next: wrap &amp; note
              </Button>
            </>
          ) : null}

          {step === 3 ? (
            <>
              <StepHeading before="wrap it," script="write it" />
              <fieldset className="m-0 mt-6 border-0 p-0">
                <legend className="mb-3 p-0 font-medium">ribbon</legend>
                <div className="flex flex-wrap gap-3">
                  {config.wraps.map((w) => (
                    <RadioChip
                      key={w.id}
                      name="ribbon"
                      checked={w.id === wrap?.id}
                      onSelect={() => {
                        draft.setWrap(w.id);
                      }}
                    >
                      <span
                        aria-hidden
                        className="size-[18px] rounded-full shadow-[inset_0_0_0_1px_rgba(74,46,36,.12)]"
                        style={{ background: w.hex }}
                      />
                      {w.name}
                      {w.price > 0 ? ` · ${formatINR(w.price)}` : ''}
                    </RadioChip>
                  ))}
                </div>
              </fieldset>
              <fieldset className="m-0 mt-[26px] border-0 p-0">
                <legend className="mb-3 p-0 font-medium">your note (we handwrite it)</legend>
                <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2">
                  <Input
                    id="note-to"
                    label="to"
                    value={draft.noteTo}
                    autoComplete="off"
                    placeholder="riya"
                    onChange={(e) => {
                      draft.setNote({ noteTo: e.target.value });
                    }}
                  />
                  <Input
                    id="note-from"
                    label="from"
                    value={draft.noteFrom}
                    autoComplete="off"
                    placeholder="meher"
                    onChange={(e) => {
                      draft.setNote({ noteFrom: e.target.value });
                    }}
                  />
                </div>
                <Textarea
                  id="note-message"
                  label="message"
                  wrapperClassName="mt-3"
                  className="min-h-[110px] rounded-[20px] py-4"
                  maxLength={NOTE_MAX}
                  value={draft.noteMessage}
                  hint={`${draft.noteMessage.length} / ${NOTE_MAX}`}
                  placeholder="happy 21st to my forever person"
                  onChange={(e) => {
                    draft.setNote({ noteMessage: e.target.value });
                  }}
                />
              </fieldset>
              <Checkbox
                className="mt-4"
                checked={draft.hidePrices}
                onCheckedChange={draft.setHidePrices}
                label="hide prices on the invoice inside the box"
              />
              <Button
                variant="dark"
                className="mt-[26px]"
                onClick={() => {
                  if (wrap && !draft.wrapId) draft.setWrap(wrap.id);
                  go(4);
                }}
              >
                review my box
              </Button>
            </>
          ) : null}

          {step === 4 && box && price ? (
            <div className="py-6 text-center lg:py-10">
              <StepHeading before="she's going to" script="love this" />
              <p className="muted mt-3">
                {box.name} · {items.length} {items.length === 1 ? 'item' : 'items'} ·{' '}
                {wrap?.name ?? ''} ribbon
                {draft.noteTo.trim() ? ` · note for ${draft.noteTo.trim()}` : ''}
              </p>
              <p className="m-0 text-[14px] text-cocoa-700">{nudgeLine(price, cap)}</p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <Button variant="dark" disabled={!canAdd} onClick={add}>
                  add box to bag · {formatINR(price.total)}
                </Button>
                <Button
                  variant="line"
                  onClick={() => {
                    go(2);
                  }}
                >
                  edit items
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      <aside
        aria-labelledby="box-preview-title"
        className="hidden rounded-[28px] bg-blush p-6 lg:sticky lg:top-28 lg:block"
      >
        {preview('box-preview-title')}
      </aside>

      {/* Mobile: the preview becomes a bottom bar that opens a sheet (section 5.4). */}
      <div className="fixed inset-x-0 bottom-[var(--tabbar-h)] z-20 flex items-center gap-3 border-t border-line bg-[rgba(255,246,244,.97)] px-4 py-3 lg:hidden">
        <button
          type="button"
          className="flex min-h-11 flex-1 flex-col items-start border-0 bg-transparent p-0 text-left"
          onClick={() => {
            setSheet(true);
          }}
          aria-haspopup="dialog"
        >
          <span className="text-[12px] text-cocoa-700">
            {box ? `${items.length} / ${cap} filled` : 'your box'}
            {price && price.saving > 0 ? ` · saving ${formatINR(price.saving)}` : ''} · view box
          </span>
          <span key={price?.total ?? 0} className="price pop text-[20px]">
            {price ? formatINR(price.total) : '—'}
          </span>
        </button>
        {step < 4 ? (
          <Button
            variant="dark"
            size="sm"
            disabled={!reachable((step + 1) as BuilderStep)}
            onClick={() => {
              go((step + 1) as BuilderStep);
            }}
          >
            next: {STEP_TITLES[(step + 1) as BuilderStep]}
          </Button>
        ) : (
          <Button variant="dark" size="sm" disabled={!canAdd} onClick={add}>
            add to bag
          </Button>
        )}
      </div>
      <Sheet open={sheet} onOpenChange={setSheet} title="your box">
        <div className="px-5 pb-6">{preview('box-sheet-title')}</div>
      </Sheet>
    </div>
  );
}
