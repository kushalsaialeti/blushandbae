'use client';

import { Menu, Search, UserRound } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';
import { Wordmark } from '@/components/brand/Wordmark';
import { HeartIcon } from '@/components/product/WishlistButton';
import { cn } from '@/lib/cn';
import { useContent } from '@/components/content/ContentProvider';
import { fetchSuggestions, type SuggestFn } from '@/lib/search';
import { MegaMenu } from './MegaMenu';
import { MobileMenu } from './MobileMenu';
import { SearchPanel } from './SearchPanel';
import { isLive, liveLinks } from '@/lib/routes';

export interface HeaderProps {
  bagCount: number;
  wishlistCount: number;
  onOpenBag: () => void;
  /** Live search suggestions (defaults to the catalogue API). */
  suggest?: SuggestFn;
}

/** Hover-out grace period before the mega menu closes (section 6.2). */
const MEGA_CLOSE_MS = 120;

function BagIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      aria-hidden
    >
      <path d="M5 8h14l-1 12H6L5 8z" />
      <path d="M9 8V6a3 3 0 0 1 6 0v2" />
    </svg>
  );
}

function CountBubble({ count, pink }: { count: number; pink?: boolean }) {
  if (count <= 0) return null;
  // Re-keying on the count replays the bump animation each time it changes.
  return (
    <span key={count} aria-hidden className={cn('count bump', pink && 'pink')}>
      {count > 99 ? '99+' : count}
    </span>
  );
}

/**
 * Sticky 76 px header (58 px on mobile): nav left, wordmark centred, search pill + account +
 * wishlist + bag right. "shop" opens the mega menu on hover or focus.
 */
export function Header({
  bagCount,
  wishlistCount,
  onOpenBag,
  suggest = fetchSuggestions,
}: HeaderProps) {
  const { navigation, published } = useContent();
  const mainNav = liveLinks(navigation.main, published);
  const pathname = usePathname();
  const megaId = useId();
  const [megaOpen, setMegaOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shopRef = useRef<HTMLAnchorElement>(null);
  /** Set while we move focus back to "shop" after Esc, so that focus doesn't reopen the menu. */
  const refocusing = useRef(false);

  const cancelClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = null;
  };
  const openMega = () => {
    cancelClose();
    setMegaOpen(true);
  };
  const closeMegaSoon = () => {
    cancelClose();
    closeTimer.current = setTimeout(() => {
      setMegaOpen(false);
    }, MEGA_CLOSE_MS);
  };
  const closeMega = () => {
    cancelClose();
    setMegaOpen(false);
  };

  useEffect(() => cancelClose, []);

  const onNavBlur = (e: FocusEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget)) closeMega();
  };
  const onNavKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape' && megaOpen) {
      e.stopPropagation();
      closeMega();
      refocusing.current = true;
      shopRef.current?.focus();
      refocusing.current = false;
    }
  };
  const onShopFocus = () => {
    if (!refocusing.current) openMega();
  };

  const isCurrent = (href: string) => {
    const path = href.split('?')[0] ?? href;
    return path === '/' ? pathname === '/' : pathname.startsWith(path);
  };

  return (
    <header className="hdr" onMouseLeave={closeMegaSoon}>
      <div className="hdr-in">
        {/* left: desktop nav / mobile menu + search */}
        <nav
          aria-label="Main"
          className="nav hidden lg:flex"
          onBlur={onNavBlur}
          onKeyDown={onNavKeyDown}
        >
          {mainNav.map((item) =>
            item.label === 'shop' ? (
              <span key={item.href} className="contents">
                <Link
                  ref={shopRef}
                  href={item.href}
                  aria-expanded={megaOpen}
                  aria-controls={megaOpen ? megaId : undefined}
                  aria-current={isCurrent(item.href) ? 'page' : undefined}
                  onMouseEnter={openMega}
                  onFocus={onShopFocus}
                >
                  {item.label}
                </Link>
                {megaOpen ? <MegaMenu id={megaId} onNavigate={closeMega} /> : null}
              </span>
            ) : (
              <Link
                key={item.href}
                href={item.href}
                onMouseEnter={closeMegaSoon}
                aria-current={isCurrent(item.href) ? 'page' : undefined}
                className={cn(item.accent && 'text-rose')}
              >
                {item.label}
              </Link>
            ),
          )}
        </nav>
        <div className="flex lg:hidden">
          <button
            type="button"
            className="ico"
            aria-label="Open menu"
            aria-expanded={menuOpen}
            onClick={() => {
              setMenuOpen(true);
            }}
          >
            <Menu aria-hidden size={22} strokeWidth={1.6} />
          </button>
          <button
            type="button"
            className="ico"
            aria-label="Search"
            onClick={() => {
              setSearchOpen(true);
            }}
          >
            <Search aria-hidden size={20} strokeWidth={1.6} />
          </button>
        </div>

        {/* centre: wordmark */}
        <Link href="/" aria-label="blush & bae home" className="tap-44 justify-self-center">
          <Wordmark height={38} heightClassName="h-6 lg:h-[38px]" priority alt="" />
        </Link>

        {/* right: search pill, account, wishlist, bag */}
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            className="search hidden w-[42px] justify-center px-0 lg:flex xl:w-[230px] xl:justify-start xl:px-4"
            onClick={() => {
              setSearchOpen(true);
            }}
          >
            <Search aria-hidden size={16} strokeWidth={1.6} />
            {/* The visible text is the accessible name (WCAG 2.5.3); icon-only below xl. */}
            <span className="hidden xl:inline">search “name tumbler”</span>
            <span className="sr-only xl:hidden">search</span>
          </button>
          {isLive('/account') ? (
            <Link href="/account" className="ico hidden lg:inline-flex" aria-label="Account">
              <UserRound aria-hidden size={22} strokeWidth={1.5} />
            </Link>
          ) : null}
          <Link
            href="/wishlist"
            className="ico"
            aria-label={`Wishlist, ${wishlistCount} ${wishlistCount === 1 ? 'item' : 'items'}`}
          >
            <HeartIcon filled={false} size={22} />
            <CountBubble count={wishlistCount} pink />
          </Link>
          <button
            type="button"
            className="ico"
            onClick={onOpenBag}
            data-bag-icon
            aria-label={`Bag, ${bagCount} ${bagCount === 1 ? 'item' : 'items'}`}
          >
            <BagIcon />
            <CountBubble count={bagCount} />
          </button>
          <span className="sr-only" aria-live="polite">
            {bagCount} {bagCount === 1 ? 'item' : 'items'} in your bag
          </span>
        </div>
      </div>

      <SearchPanel
        open={searchOpen}
        onOpenChange={setSearchOpen}
        suggest={suggest}
        trending={navigation.trendingSearches}
      />
      <MobileMenu open={menuOpen} onOpenChange={setMenuOpen} />
    </header>
  );
}
