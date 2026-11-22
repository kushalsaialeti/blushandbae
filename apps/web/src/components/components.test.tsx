import { rupees } from '@bb/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Link from 'next/link';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { routerPush } from '@/test/setup';
import { BagDrawer, type BagLine } from './layout/BagDrawer';
import { SearchPanel } from './layout/SearchPanel';
import { ProductCard, type ProductCardData } from './product/ProductCard';
import { Button } from './ui/Button';
import { Chip } from './ui/Chip';
import { Input } from './ui/Field';
import { MotionProvider } from './ui/MotionProvider';

const product: ProductCardData = {
  id: 'p1',
  slug: 'pearl-drop-huggie-hoops',
  name: 'Pearl Drop Huggie Hoops',
  price: rupees(649),
  mrp: rupees(899),
  badge: 'new',
  images: [],
  rating: { average: 4.9, count: 312 },
  stockLeft: 3,
  swatches: [
    { name: 'gold', hex: '#C9A96E' },
    { name: 'silver', hex: '#D9D4CC' },
  ],
};

describe('Button', () => {
  it('maps variants and sizes to the canvas classes', () => {
    render(
      <>
        <Button>dark</Button>
        <Button variant="rose" size="sm">
          rose
        </Button>
      </>,
    );
    expect(screen.getByRole('button', { name: 'dark' })).toHaveClass('btn', 'btn-dark');
    expect(screen.getByRole('button', { name: 'dark' })).toHaveAttribute('type', 'button');
    expect(screen.getByRole('button', { name: 'rose' })).toHaveClass('btn-rose', 'btn-sm');
  });

  it('renders a link with button styles via asChild', () => {
    render(
      <Button asChild variant="line">
        <Link href="/shop">shop</Link>
      </Button>,
    );
    expect(screen.getByRole('link', { name: 'shop' })).toHaveClass('btn', 'btn-line');
  });
});

describe('Chip', () => {
  it('exposes its on state as aria-pressed', () => {
    render(<Chip on>hoops</Chip>);
    const chip = screen.getByRole('button', { name: 'hoops' });
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    expect(chip).toHaveClass('chip', 'on');
  });
});

describe('Input', () => {
  it('labels the field and wires the error with aria-invalid', () => {
    render(<Input label="pincode" error="Enter a 6-digit pincode." />);
    const input = screen.getByLabelText('pincode');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Enter a 6-digit pincode.');
  });

  it('uses the hint as the description when valid', () => {
    render(<Input label="email" hint="for your invoice" />);
    const input = screen.getByLabelText('email');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).toHaveAccessibleDescription('for your invoice');
  });
});

describe('ProductCard', () => {
  it('shows badge, low stock, rating, price, MRP, % off and swatches', () => {
    render(
      <ProductCard product={product} wished={false} onToggleWish={vi.fn()} onQuickAdd={vi.fn()} />,
    );
    const card = screen.getByRole('article');
    expect(within(card).getByText('new')).toBeInTheDocument();
    expect(within(card).getByText('only 3 left')).toBeInTheDocument();
    expect(within(card).getByText('₹649')).toBeInTheDocument();
    expect(within(card).getByText('28% off')).toBeInTheDocument();
    expect(within(card).getByRole('list', { name: 'colours' }).children).toHaveLength(2);
    expect(within(card).getByRole('link', { name: product.name })).toHaveAttribute(
      'href',
      '/products/pearl-drop-huggie-hoops',
    );
  });

  it('hides MRP and % off when there is no saving, and low stock above the threshold', () => {
    render(
      <ProductCard
        product={{ ...product, mrp: product.price, stockLeft: 40 }}
        wished={false}
        onToggleWish={vi.fn()}
      />,
    );
    expect(screen.queryByText(/% off/)).not.toBeInTheDocument();
    expect(screen.queryByText(/left$/)).not.toBeInTheDocument();
  });

  it('toggles the wishlist heart with aria-pressed', async () => {
    const user = userEvent.setup();
    function Harness() {
      const [wished, setWished] = useState(false);
      return (
        <ProductCard
          product={product}
          wished={wished}
          onToggleWish={() => {
            setWished((w) => !w);
          }}
        />
      );
    }
    render(<Harness />);
    const heart = screen.getByRole('button', { name: /save pearl drop huggie hoops/i });
    expect(heart).toHaveAttribute('aria-pressed', 'false');
    await user.click(heart);
    const on = screen.getByRole('button', { name: /remove pearl drop huggie hoops/i });
    expect(on).toHaveAttribute('aria-pressed', 'true');
    expect(on.querySelectorAll('.petal')).toHaveLength(5);
  });

  it('quick-adds when it can, otherwise links to choose options', async () => {
    const user = userEvent.setup();
    const add = vi.fn();
    const { unmount } = render(
      <ProductCard product={product} wished={false} onToggleWish={vi.fn()} onQuickAdd={add} />,
    );
    await user.click(
      screen.getByRole('button', { name: /quick add · ₹649, pearl drop huggie hoops/i }),
    );
    expect(add).toHaveBeenCalledOnce();
    unmount();
    render(<ProductCard product={product} wished={false} onToggleWish={vi.fn()} />);
    expect(screen.getByRole('link', { name: /choose options/i })).toHaveAttribute(
      'href',
      '/products/pearl-drop-huggie-hoops',
    );
  });

  it('shows sold out and no add button when stock is 0', () => {
    render(
      <ProductCard
        product={{ ...product, stockLeft: 0 }}
        wished={false}
        onToggleWish={vi.fn()}
        onQuickAdd={vi.fn()}
      />,
    );
    expect(screen.getByText('sold out')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /quick add/i })).not.toBeInTheDocument();
  });
});

describe('BagDrawer', () => {
  const lines: BagLine[] = [
    { id: 'l1', name: 'Satin Bow Claw Clips', quantity: 1, lineTotal: rupees(399) },
  ];

  function renderDrawer(overrides: Partial<Parameters<typeof BagDrawer>[0]> = {}) {
    const props = {
      open: true,
      onOpenChange: vi.fn(),
      lines,
      subtotal: rupees(399),
      freeShippingThreshold: rupees(799),
      onQuantityChange: vi.fn(),
      onRemove: vi.fn(),
      checkoutHref: '/checkout',
      bagHref: '/bag',
      ...overrides,
    };
    render(
      <MotionProvider>
        <BagDrawer {...props} />
      </MotionProvider>,
    );
    return props;
  }

  it('is a labelled dialog with the free-shipping progress', () => {
    renderDrawer();
    const dialog = screen.getByRole('dialog', { name: /your bag/i });
    expect(within(dialog).getByText('you’re ₹400 away from free shipping ♡')).toBeInTheDocument();
    expect(within(dialog).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
    expect(within(dialog).getByRole('link', { name: 'checkout securely' })).toHaveAttribute(
      'href',
      '/checkout',
    );
  });

  it('hides checkout and "view bag" until those pages exist', () => {
    renderDrawer({ checkoutHref: null, bagHref: null });
    const dialog = screen.getByRole('dialog', { name: /your bag/i });
    expect(within(dialog).queryByRole('link', { name: 'checkout securely' })).toBeNull();
    expect(within(dialog).queryByRole('link', { name: 'view bag' })).toBeNull();
  });

  it('celebrates free shipping at the threshold', () => {
    renderDrawer({ subtotal: rupees(799) });
    expect(screen.getByText(/yay, free shipping unlocked/)).toBeInTheDocument();
  });

  it('changes quantity and removes lines', async () => {
    const user = userEvent.setup();
    const props = renderDrawer();
    expect(screen.getByRole('button', { name: /decrease quantity/i })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /increase quantity/i }));
    expect(props.onQuantityChange).toHaveBeenCalledWith('l1', 2);
    await user.click(screen.getByRole('button', { name: /remove satin bow claw clips/i }));
    expect(props.onRemove).toHaveBeenCalledWith('l1');
  });

  it('shows the empty state', () => {
    renderDrawer({ lines: [], subtotal: 0 });
    expect(screen.getByText(/your bag is/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'shop new in' })).toBeInTheDocument();
  });
});

describe('SearchPanel', () => {
  it('suggests after 2 characters and supports arrow keys + Enter', async () => {
    const user = userEvent.setup();
    const suggest = vi.fn(() =>
      Promise.resolve({
        categories: [{ slug: 'tumblers', name: 'tumblers' }],
        products: [{ slug: 'name-tumbler', name: 'Name Tumbler', price: rupees(799) }],
      }),
    );
    routerPush.mockClear();
    render(
      <MotionProvider>
        <SearchPanel open onOpenChange={vi.fn()} suggest={suggest} trending={['claw clips']} />
      </MotionProvider>,
    );
    const box = screen.getByRole('combobox', { name: /search products/i });
    expect(screen.getByRole('option', { name: 'claw clips' })).toBeInTheDocument();

    await user.type(box, 't');
    expect(suggest).not.toHaveBeenCalled();
    await user.type(box, 'u');
    await waitFor(() => {
      expect(screen.getByRole('option', { name: /name tumbler/i })).toBeInTheDocument();
    });
    expect(suggest).toHaveBeenLastCalledWith('tu', expect.any(AbortSignal));

    await user.keyboard('{ArrowDown}{ArrowDown}');
    const active = screen.getByRole('option', { name: /name tumbler/i });
    expect(box).toHaveAttribute('aria-activedescendant', active.id);
    expect(active).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{Enter}');
    expect(routerPush).toHaveBeenCalledWith('/products/name-tumbler');
  });

  it('submits a full search and remembers it', async () => {
    const user = userEvent.setup();
    routerPush.mockClear();
    render(
      <MotionProvider>
        <SearchPanel
          open
          onOpenChange={vi.fn()}
          suggest={() => Promise.resolve({ products: [], categories: [] })}
        />
      </MotionProvider>,
    );
    await user.type(screen.getByRole('combobox'), 'pearl{Enter}');
    expect(routerPush).toHaveBeenCalledWith('/search?q=pearl');
    expect(JSON.parse(window.localStorage.getItem('bb:recent-searches') ?? '[]')).toEqual([
      'pearl',
    ]);
  });
});
