import { describe, expect, it } from 'vitest';
import {
  MAX_ACTIVE_ADMINS,
  ORDER_STATUSES,
  ORDER_TRANSITIONS,
  PERMISSIONS,
  canTransition,
  checkTransition,
  formatOrderNumber,
  hasPermission,
  isTerminalStatus,
  restocksOn,
  type OrderStatus,
  type StaffPrincipal,
} from './domain';

describe('order status transitions (section 11.3)', () => {
  const allowed: [OrderStatus, OrderStatus][] = [
    ['pending_payment', 'confirmed'],
    ['pending_payment', 'cancelled'],
    ['confirmed', 'packed'],
    ['confirmed', 'cancelled'],
    ['packed', 'shipped'],
    ['packed', 'cancelled'],
    ['shipped', 'delivered'],
    ['shipped', 'rto'],
  ];

  it('allows exactly the listed transitions and rejects every other pair', () => {
    const allowedKeys = new Set(allowed.map(([a, b]) => `${a}>${b}`));
    for (const from of ORDER_STATUSES) {
      for (const to of ORDER_STATUSES) {
        expect(canTransition(from, to), `${from} → ${to}`).toBe(allowedKeys.has(`${from}>${to}`));
      }
    }
  });

  it('treats delivered, cancelled and rto as terminal', () => {
    expect(ORDER_STATUSES.filter(isTerminalStatus)).toEqual(['delivered', 'cancelled', 'rto']);
    expect(Object.keys(ORDER_TRANSITIONS)).toEqual([...ORDER_STATUSES]);
  });

  it('requires courier and AWB to ship', () => {
    expect(checkTransition({ from: 'packed', to: 'shipped' })).toMatchObject({
      ok: false,
      code: 'courier_and_awb_required',
    });
    expect(
      checkTransition({ from: 'packed', to: 'shipped', courier: 'Delhivery', awb: ' ' }),
    ).toMatchObject({ ok: false });
    expect(
      checkTransition({ from: 'packed', to: 'shipped', courier: 'Delhivery', awb: '1234' }),
    ).toEqual({ ok: true });
    expect(checkTransition({ from: 'delivered', to: 'packed' })).toMatchObject({
      ok: false,
      code: 'invalid_transition',
    });
  });

  it('restocks on cancelled and rto only', () => {
    expect(ORDER_STATUSES.filter(restocksOn)).toEqual(['cancelled', 'rto']);
  });
});

describe('permissions', () => {
  it('caps active admins at 3', () => {
    expect(MAX_ACTIVE_ADMINS).toBe(3);
  });

  it('gives the super admin every permission', () => {
    const owner: StaffPrincipal = { role: 'super_admin', status: 'active', permissions: [] };
    for (const p of PERMISSIONS) expect(hasPermission(owner, p)).toBe(true);
  });

  it('gives an admin only the ticked permissions', () => {
    const ordersOnly: StaffPrincipal = { role: 'admin', status: 'active', permissions: ['orders'] };
    expect(hasPermission(ordersOnly, 'orders')).toBe(true);
    expect(hasPermission(ordersOnly, 'products')).toBe(false);
    expect(hasPermission(ordersOnly, 'settings')).toBe(false);
  });

  it('denies disabled staff and customers', () => {
    expect(
      hasPermission({ role: 'super_admin', status: 'disabled', permissions: [] }, 'orders'),
    ).toBe(false);
    expect(
      hasPermission({ role: 'customer', status: 'active', permissions: ['orders'] }, 'orders'),
    ).toBe(false);
  });
});

describe('order numbers', () => {
  it('formats BB + sequence from 10001', () => {
    expect(formatOrderNumber(10001)).toBe('BB10001');
    expect(() => formatOrderNumber(10000)).toThrow(RangeError);
  });
});
