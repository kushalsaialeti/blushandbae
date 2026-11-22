import { describe, expect, it } from 'vitest';
import { can } from '@/lib/admin-session';
import { ADMIN_NAV, needFor } from './AdminShell';
import { paiseFromText, textFromPaise } from './ui';

describe('admin permissions in the UI', () => {
  it('maps every page to the permission the API checks', () => {
    expect(needFor('/admin')).toBeNull();
    expect(needFor('/admin/orders/abc')).toBe('orders');
    expect(needFor('/admin/products/new')).toBe('products');
    expect(needFor('/admin/gift-boxes')).toBe('products');
    expect(needFor('/admin/settings')).toBe('settings');
    expect(needFor('/admin/team')).toBe('super');
    expect(needFor('/admin/audit')).toBe('super');
  });

  it('shows the owner everything and an orders-only admin only the dashboard and orders', () => {
    const owner = { id: '1', email: 'o', name: 'o', role: 'super_admin' as const, permissions: [] };
    const packer = {
      id: '2',
      email: 'p',
      name: 'p',
      role: 'admin' as const,
      permissions: ['orders' as const],
    };
    expect(
      ADMIN_NAV.filter(
        (n) =>
          n.need === null ||
          can(
            { ...owner, permissions: ['orders', 'products', 'settings', 'coupons', 'customers'] },
            n.need,
          ),
      ),
    ).toHaveLength(ADMIN_NAV.length);
    expect(
      ADMIN_NAV.filter((n) => n.need === null || can(packer, n.need)).map((n) => n.label),
    ).toEqual(['dashboard', 'orders']);
    expect(can(packer, 'super')).toBe(false);
    expect(can(null, 'orders')).toBe(false);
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
