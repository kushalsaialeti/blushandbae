/**
 * The admin's information architecture: grouped navigation, the phone tab bar and the command
 * palette's actions all come from here, filtered by the signed-in admin's permissions. The API
 * enforces every permission again; this only decides what to show.
 *
 * Only pages that exist are listed (rule 7): a group appears once its first page is built.
 */
import type { AdminMe, Permission } from '@bb/shared';
import { can } from './admin-session';

/**
 * What a page needs: a permission, any one of several permissions, the owner ('super'), or nothing
 * (any admin).
 */
export type Need = Permission | readonly Permission[] | 'super' | null;

export interface NavItem {
  href: string;
  label: string;
  need: Need;
}

export type NavGroupId = 'overview' | 'operations' | 'catalogue' | 'studio' | 'marketing' | 'admin';

export interface NavGroup {
  id: NavGroupId;
  label: string;
  items: NavItem[];
}

export const ADMIN_NAV_GROUPS: readonly NavGroup[] = [
  {
    id: 'overview',
    label: 'overview',
    items: [{ href: '/admin', label: 'dashboard', need: null }],
  },
  {
    id: 'operations',
    label: 'orders & customers',
    items: [
      { href: '/admin/orders', label: 'orders', need: 'orders' },
      { href: '/admin/customers', label: 'customers', need: 'customers' },
    ],
  },
  {
    id: 'catalogue',
    label: 'catalogue',
    items: [
      { href: '/admin/products', label: 'products', need: 'products' },
      { href: '/admin/categories', label: 'categories', need: 'products' },
      { href: '/admin/collections', label: 'collections', need: 'products' },
      { href: '/admin/gift-boxes', label: 'gift box setup', need: 'products' },
      { href: '/admin/reviews', label: 'reviews', need: 'reviews' },
    ],
  },
  {
    id: 'studio',
    label: 'content studio',
    items: [
      { href: '/admin/content', label: 'website content', need: 'content' },
      { href: '/admin/media', label: 'media library', need: ['products', 'content'] },
    ],
  },
  {
    id: 'marketing',
    label: 'marketing',
    items: [{ href: '/admin/coupons', label: 'coupons', need: 'coupons' }],
  },
  {
    id: 'admin',
    label: 'administration',
    items: [
      { href: '/admin/settings', label: 'sign-in & checkout', need: 'settings' },
      { href: '/admin/team', label: 'team', need: 'super' },
      { href: '/admin/audit', label: 'audit log', need: 'super' },
    ],
  },
];

/** Every page, flat, in menu order. */
export const ADMIN_NAV: readonly NavItem[] = ADMIN_NAV_GROUPS.flatMap((g) => g.items);

export function allowed(admin: AdminMe | null, need: Need): boolean {
  if (need === null) return admin !== null;
  if (Array.isArray(need)) return need.some((p: Permission) => can(admin, p));
  return can(admin, need as Permission | 'super');
}

/** The groups and pages this admin can open; empty groups are left out. */
export function visibleGroups(admin: AdminMe | null): NavGroup[] {
  return ADMIN_NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((i) => allowed(admin, i.need)),
  })).filter((g) => g.items.length > 0);
}

/** The nav item a path belongs to (longest matching prefix), if any. */
export function navItemFor(pathname: string): NavItem | null {
  if (pathname === '/admin') return ADMIN_NAV[0] ?? null;
  return (
    ADMIN_NAV.filter(
      (n) => n.href !== '/admin' && (pathname === n.href || pathname.startsWith(`${n.href}/`)),
    ).sort((a, b) => b.href.length - a.href.length)[0] ?? null
  );
}

/** The permission a path needs. */
export function needFor(pathname: string): Need {
  return navItemFor(pathname)?.need ?? null;
}

/** The group a path belongs to (for the phone tab bar's active state). */
export function groupFor(pathname: string): NavGroupId | null {
  const item = navItemFor(pathname);
  if (!item) return null;
  return ADMIN_NAV_GROUPS.find((g) => g.items.includes(item))?.id ?? null;
}

export interface MobileTab {
  group: NavGroupId;
  label: string;
  href: string;
}

/** Phone tab bar candidates, in order; each opens the first page of its group the admin can see. */
const TAB_GROUPS: readonly { group: NavGroupId; label: string }[] = [
  { group: 'overview', label: 'home' },
  { group: 'operations', label: 'orders' },
  { group: 'catalogue', label: 'catalogue' },
  { group: 'studio', label: 'studio' },
  { group: 'marketing', label: 'marketing' },
];

/** Up to four tabs; "more" (every page) is always added after them. */
export function mobileTabs(admin: AdminMe | null): MobileTab[] {
  const groups = visibleGroups(admin);
  return TAB_GROUPS.flatMap((t) => {
    const first = groups.find((g) => g.id === t.group)?.items[0];
    return first ? [{ group: t.group, label: t.label, href: first.href }] : [];
  }).slice(0, 4);
}

export interface QuickAction {
  id: string;
  label: string;
  href: string;
  need: Need;
}

/** Shortcuts shown on the dashboard and in the command palette. */
export const QUICK_ACTIONS: readonly QuickAction[] = [
  { id: 'add-product', label: 'add a product', href: '/admin/products/new', need: 'products' },
  {
    id: 'edit-home',
    label: 'edit the home page',
    href: '/admin/content/home',
    need: 'content',
  },
  {
    id: 'announcements',
    label: 'change the announcement bar',
    href: '/admin/content/announcements',
    need: 'content',
  },
  { id: 'collections', label: 'manage collections', href: '/admin/collections', need: 'products' },
  { id: 'coupons', label: 'manage coupons', href: '/admin/coupons', need: 'coupons' },
  {
    id: 'to-pack',
    label: 'orders to pack',
    href: '/admin/orders?status=confirmed',
    need: 'orders',
  },
  { id: 'store', label: 'view the store', href: '/', need: null },
];

export function quickActions(admin: AdminMe | null): QuickAction[] {
  return QUICK_ACTIONS.filter((a) => allowed(admin, a.need));
}
