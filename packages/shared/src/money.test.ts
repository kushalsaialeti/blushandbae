import { describe, expect, it } from 'vitest';
import {
  assertPaise,
  formatINR,
  isPaise,
  percentOf,
  percentOff,
  rupees,
  sumPaise,
  toRupees,
} from './money';

describe('formatINR', () => {
  it('uses en-IN lakh grouping and drops whole-rupee decimals', () => {
    expect(formatINR(0)).toBe('₹0');
    expect(formatINR(799_00)).toBe('₹799');
    expect(formatINR(2_147_00)).toBe('₹2,147');
    expect(formatINR(1_24_999_00)).toBe('₹1,24,999');
    expect(formatINR(1_00_00_000_00)).toBe('₹1,00,00,000');
  });

  it('shows two decimals when there are paise', () => {
    expect(formatINR(12_50)).toBe('₹12.50');
    expect(formatINR(1)).toBe('₹0.01');
    expect(formatINR(1_00_000_05)).toBe('₹1,00,000.05');
  });

  it('uses a true minus sign for negatives', () => {
    expect(formatINR(-100_00)).toBe('−₹100');
  });

  it('refuses floats', () => {
    expect(() => formatINR(10.5)).toThrow(RangeError);
    expect(() => formatINR(Number.NaN)).toThrow(RangeError);
  });
});

describe('conversions', () => {
  it('converts rupees to paise without float drift', () => {
    expect(rupees(799)).toBe(79900);
    expect(rupees(0.1 + 0.2)).toBe(30);
    expect(rupees(19.99)).toBe(1999);
    expect(toRupees(1999)).toBe(19.99);
    expect(() => rupees(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it('validates paise', () => {
    expect(isPaise(100)).toBe(true);
    expect(isPaise(1.5)).toBe(false);
    expect(isPaise('100')).toBe(false);
    expect(assertPaise(5)).toBe(5);
    expect(() => assertPaise(0.5, 'price')).toThrow(/price/);
    expect(sumPaise([100, 250, 1])).toBe(351);
  });
});

describe('percentages', () => {
  it('percentOff rounds to a whole percent and is 0 without a saving', () => {
    expect(percentOff(799_00, 999_00)).toBe(20);
    expect(percentOff(649_00, 899_00)).toBe(28);
    expect(percentOff(399_00, 399_00)).toBe(0);
    expect(percentOff(500_00, 400_00)).toBe(0);
    expect(percentOff(0, 0)).toBe(0);
  });

  it('percentOf rounds down to the paisa', () => {
    expect(percentOf(10_000, 12)).toBe(1200);
    expect(percentOf(999, 8)).toBe(79);
    expect(() => percentOf(100, -1)).toThrow(RangeError);
  });
});
