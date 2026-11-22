'use client';

import { useState } from 'react';
import { ScriptWord } from '@/components/brand/ScriptWord';
import { ProductCard, type ProductCardData } from '@/components/product/ProductCard';
import { Accordion } from '@/components/ui/Accordion';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip } from '@/components/ui/Chip';
import { Input, Textarea } from '@/components/ui/Field';
import { Dialog, Drawer, Sheet } from '@/components/ui/Overlay';
import { Select } from '@/components/ui/Select';
import { ProductCardSkeleton } from '@/components/ui/Skeleton';
import { Switch } from '@/components/ui/Switch';
import { Tabs } from '@/components/ui/Tabs';
import { toast } from '@/components/ui/Toast';
import { demoProducts } from './demo-data';
import { useDemoStore } from './StyleguideChrome';
import { liveHref } from '@/lib/routes';

export function DemoProductCard({
  product,
  compact,
}: {
  product: ProductCardData;
  compact?: boolean;
}) {
  const store = useDemoStore();
  // The tumbler needs a name before it can go in the bag, so it links to its page instead.
  const needsChoice = product.id === 'p6';
  return (
    <ProductCard
      product={product}
      compact={compact}
      wished={store.isWished(product.id)}
      onToggleWish={() => {
        store.toggleWish(product.id);
      }}
      onQuickAdd={
        needsChoice
          ? undefined
          : () => {
              store.addToBag(product);
            }
      }
    />
  );
}

export function ProductGridDemo() {
  const [tab, setTab] = useState<'trending' | 'best' | 'gifts'>('trending');
  const order = {
    trending: ['p6', 'p2', 'p5', 'p1', 'p8', 'p3', 'p7', 'p4'],
    best: ['p2', 'p6', 'p1', 'p7', 'p5', 'p4', 'p8', 'p3'],
    gifts: ['p8', 'p4', 'p6', 'p3', 'p1', 'p7', 'p5', 'p2'],
  } as const;
  const grid = (ids: readonly string[]) => (
    <div className="mt-8 grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-6 lg:gap-y-10">
      {ids.map((id) => {
        const p = demoProducts.find((x) => x.id === id);
        return p ? <DemoProductCard key={id} product={p} /> : null;
      })}
    </div>
  );
  return (
    <div className="text-center">
      <h3 className="h2 m-0">
        what everyone&apos;s <ScriptWord>adding</ScriptWord>
      </h3>
      <div className="mt-[22px] text-left">
        <Tabs
          label="Trending products"
          value={tab}
          onValueChange={setTab}
          listClassName="flex justify-center"
          items={[
            { value: 'trending', label: 'trending now', content: grid(order.trending) },
            { value: 'best', label: 'bestsellers', content: grid(order.best) },
            { value: 'gifts', label: 'gifts she’ll love', content: grid(order.gifts) },
          ]}
        />
      </div>
    </div>
  );
}

export function FormsDemo() {
  const [pincode, setPincode] = useState('5000');
  const [note, setNote] = useState('happy 21st to my forever person. stay this cute.');
  const [sort, setSort] = useState<
    'featured' | 'newest' | 'price_asc' | 'price_desc' | 'top_rated'
  >('featured');
  const [gift, setGift] = useState(true);
  const [cod, setCod] = useState(true);
  const [band, setBand] = useState<number | null>(499);
  const pinError = pincode.length !== 6 ? 'Enter a 6-digit pincode.' : undefined;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-4">
        <Input label="full name" placeholder="e.g. Riya Sharma" autoComplete="name" />
        <Input
          label="pincode"
          inputMode="numeric"
          maxLength={6}
          value={pincode}
          onChange={(e) => {
            setPincode(e.target.value.replace(/\D/g, '').slice(0, 6));
          }}
          error={pinError}
        />
        <Input label="email" type="email" hint="for your invoice and order updates" />
        <Textarea
          label="your note (we handwrite it)"
          maxLength={160}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
          }}
          hint={`${note.length} / 160`}
        />
      </div>
      <div className="flex flex-col gap-5">
        <Select
          label="sort products"
          hideLabel
          prefix="sort:"
          value={sort}
          onValueChange={setSort}
          options={[
            { value: 'featured', label: 'featured' },
            { value: 'newest', label: 'newest' },
            { value: 'price_asc', label: 'price: low to high' },
            { value: 'price_desc', label: 'price: high to low' },
            { value: 'top_rated', label: 'top rated' },
          ]}
        />
        <div className="flex flex-wrap gap-2" role="group" aria-label="price band">
          {[299, 499, 999].map((b) => (
            <Chip
              key={b}
              compact
              on={band === b}
              onClick={() => {
                setBand(band === b ? null : b);
              }}
            >
              under ₹{b}
            </Chip>
          ))}
          <Chip compact disabled>
            sold out
          </Chip>
        </div>
        <div className="rounded-[16px] border border-dashed border-rosegold px-4 py-3.5">
          <Checkbox
            checked={gift}
            onCheckedChange={setGift}
            label={<b className="font-medium">make it a gift · ₹49</b>}
            description="blush box, satin ribbon, handwritten note, prices hidden"
          />
        </div>
        <Switch
          checked={cod}
          onCheckedChange={setCod}
          label="cash on delivery enabled"
          description="admin setting example"
        />
      </div>
    </div>
  );
}

export function OverlaysDemo() {
  const [drawer, setDrawer] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [dialog, setDialog] = useState(false);
  const store = useDemoStore();
  return (
    <div className="flex flex-wrap gap-3">
      <Button
        variant="line"
        onClick={() => {
          setDrawer(true);
        }}
      >
        open a drawer
      </Button>
      <Button
        variant="line"
        onClick={() => {
          setSheet(true);
        }}
      >
        open a bottom sheet
      </Button>
      <Button
        variant="line"
        onClick={() => {
          setDialog(true);
        }}
      >
        open a dialog
      </Button>
      <Button variant="line" onClick={store.openBag}>
        open the bag drawer
      </Button>
      <Button
        variant="dark"
        onClick={() => {
          const bag = liveHref('/bag');
          toast(
            'Satin Bow Claw Clips added to bag',
            bag ? { label: 'view bag', href: bag } : undefined,
          );
        }}
      >
        show a toast
      </Button>

      <Drawer open={drawer} onOpenChange={setDrawer} title="filters">
        <div className="flex-1 overflow-y-auto p-6">
          <p className="muted mt-0 text-[15px]">
            Focus is trapped inside. Press Esc or click the scrim to close; focus returns to the
            button.
          </p>
          <Button
            onClick={() => {
              setDrawer(false);
            }}
          >
            done
          </Button>
        </div>
      </Drawer>
      <Sheet open={sheet} onOpenChange={setSheet} title="sort by">
        <div className="mt-2 flex flex-col">
          {['recommended', 'price: low to high', 'price: high to low', 'newest'].map((s) => (
            <button
              key={s}
              type="button"
              className="flex min-h-11 justify-between border-0 border-b border-line bg-transparent px-1 py-[15px] text-left text-[15px]"
              onClick={() => {
                setSheet(false);
              }}
            >
              {s}
            </button>
          ))}
        </div>
      </Sheet>
      <Dialog
        open={dialog}
        onOpenChange={setDialog}
        title="write a review"
        description="Only verified buyers can review. New reviews appear after a quick check."
      >
        <div className="flex justify-end gap-3">
          <Button
            variant="line"
            size="sm"
            onClick={() => {
              setDialog(false);
            }}
          >
            cancel
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setDialog(false);
            }}
          >
            continue
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

export function AccordionDemo() {
  return (
    <Accordion
      defaultOpen="details"
      items={[
        {
          id: 'details',
          title: 'product details',
          content:
            'Double-wall stainless steel, keeps drinks cold for 12 hours and hot for 6. 600 ml, fits most car cup holders. Name is UV-printed, not a sticker.',
        },
        {
          id: 'care',
          title: 'size & care',
          content: 'Height 21 cm, base 7.5 cm, weight 340 g. Hand wash only.',
        },
        {
          id: 'shipping',
          title: 'shipping, COD & returns',
          content:
            'Personalised orders ship in 48 hours. COD on eligible pincodes. Replacement within 7 days if damaged.',
        },
      ]}
    />
  );
}

export function SkeletonDemo() {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-6">
      {[0, 1, 2, 3].map((i) => (
        <ProductCardSkeleton key={i} />
      ))}
    </div>
  );
}
