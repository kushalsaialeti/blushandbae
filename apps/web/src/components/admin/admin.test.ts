import { PERMISSIONS, type Permission } from '@bb/shared';
import { describe, expect, it } from 'vitest';
import { can } from '@/lib/admin-session';
import {
  ADMIN_NAV,
  allowed,
  groupFor,
  mobileTabs,
  needFor,
  quickActions,
  visibleGroups,
} from '@/lib/admin-nav';
import { filterEntries } from './CommandPalette';
import { accessSummary, togglePermission } from './TeamAdmin';
import { paiseFromText, textFromPaise } from './ui';

const owner = {
  id: '1',
  email: 'o',
  name: 'o',
  role: 'super_admin' as const,
  permissions: [...PERMISSIONS],
};
const member = (permissions: Permission[]) => ({
  id: '2',
  email: 'm',
  name: 'm',
  role: 'admin' as const,
  permissions,
});

describe('admin permissions in the UI', () => {
  it('maps every page to the permission the API checks', () => {
    expect(needFor('/admin')).toBeNull();
    expect(needFor('/admin/orders/abc')).toBe('orders');
    expect(needFor('/admin/products/new')).toBe('products');
    expect(needFor('/admin/gift-boxes')).toBe('products');
    expect(needFor('/admin/settings')).toBe('settings');
    expect(needFor('/admin/reviews')).toBe('reviews');
    expect(needFor('/admin/team')).toBe('super');
    expect(needFor('/admin/audit')).toBe('super');
  });

  it('shows the owner everything and an orders-only admin only the dashboard and orders', () => {
    const packer = member(['orders']);
    expect(ADMIN_NAV.filter((n) => allowed(owner, n.need))).toHaveLength(ADMIN_NAV.length);
    expect(ADMIN_NAV.filter((n) => allowed(packer, n.need)).map((n) => n.label)).toEqual([
      'dashboard',
      'orders',
    ]);
    // The media library is open to catalogue or content admins.
    expect(needFor('/admin/media/abc')).toEqual(['products', 'content']);
    expect(allowed(member(['content']), needFor('/admin/media'))).toBe(true);
    expect(allowed(member(['products']), needFor('/admin/media'))).toBe(true);
    expect(allowed(packer, needFor('/admin/media'))).toBe(false);
    expect(can(packer, 'super')).toBe(false);
    expect(can(null, 'orders')).toBe(false);
  });
});

describe('admin navigation', () => {
  it('groups pages and hides empty groups', () => {
    expect(visibleGroups(owner).map((g) => g.id)).toEqual([
      'overview',
      'operations',
      'catalogue',
      'studio',
      'marketing',
      'admin',
    ]);
    const editor = member(['content']);
    expect(visibleGroups(editor).map((g) => g.id)).toEqual(['overview', 'studio']);
    // A products-only member sees the catalogue pages except review moderation.
    const catalogue = visibleGroups(member(['products'])).find((g) => g.id === 'catalogue');
    expect(catalogue?.items.map((i) => i.label)).not.toContain('reviews');
  });

  it('builds at most four phone tabs from what the admin can open', () => {
    expect(mobileTabs(owner).map((t) => t.label)).toEqual([
      'home',
      'orders',
      'catalogue',
      'studio',
    ]);
    expect(mobileTabs(member(['reviews'])).map((t) => [t.label, t.href])).toEqual([
      ['home', '/admin'],
      ['catalogue', '/admin/reviews'],
    ]);
    expect(groupFor('/admin/products/abc')).toBe('catalogue');
    expect(groupFor('/admin')).toBe('overview');
    expect(groupFor('/admin/settings')).toBe('admin');
  });

  it('offers only quick actions the admin can use', () => {
    expect(quickActions(member(['orders'])).map((a) => a.id)).toEqual(['to-pack', 'store']);
    expect(quickActions(owner).length).toBeGreaterThan(4);
  });
});

describe('command palette', () => {
  const entries = [
    { id: '1', label: 'coupons', hint: 'marketing', href: '/admin/coupons' },
    { id: '2', label: 'add a product', hint: 'action', href: '/admin/products/new' },
    { id: '3', label: 'products', hint: 'catalogue', href: '/admin/products' },
  ];
  it('matches every typed word against label and hint, in any case', () => {
    expect(filterEntries(entries, '')).toHaveLength(3);
    expect(filterEntries(entries, 'PROD').map((e) => e.id)).toEqual(['2', '3']);
    expect(filterEntries(entries, 'product action').map((e) => e.id)).toEqual(['2']);
    expect(filterEntries(entries, 'marketing')).toHaveLength(1);
    expect(filterEntries(entries, 'zzz')).toEqual([]);
  });
});

describe('team permissions', () => {
  it('keeps dependent permissions consistent', () => {
    expect(togglePermission([], 'products.publish', true)).toEqual([
      'products',
      'products.publish',
    ]);
    expect(togglePermission(['products', 'products.publish', 'orders'], 'products', false)).toEqual(
      ['orders'],
    );
    expect(togglePermission(['products'], 'products.archive', true)).toEqual([
      'products',
      'products.archive',
    ]);
  });

  it('names a matching role preset, or lists the permissions', () => {
    expect(accessSummary(['customers', 'orders'])).toBe('order manager');
    expect(accessSummary(['orders', 'coupons'])).toBe('Orders, Coupons');
  });
});

describe('rupee fields', () => {
  it('turn typed rupees into paise and back', () => {
    expect(paiseFromText('₹1,249.50')).toBe(124_950);
    expect(paiseFromText('299')).toBe(29_900);
    expect(paiseFromText('')).toBeNull();
    expect(paiseFromText('abc')).toBeNull();
    expect(paiseFromText('-5')).toBeNull();
    expect(textFromPaise(124_950)).toBe('1249.5');
    expect(textFromPaise(null)).toBe('');
  });
});
