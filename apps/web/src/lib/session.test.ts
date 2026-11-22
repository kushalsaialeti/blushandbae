import { describe, expect, it } from 'vitest';
import { safeNext } from './session';

describe('safeNext (no open redirects after sign-in)', () => {
  it('keeps same-site paths and refuses everything else', () => {
    expect(safeNext('/account/orders/BB10001')).toBe('/account/orders/BB10001');
    expect(safeNext('/checkout')).toBe('/checkout');
    for (const bad of [
      'https://evil.test',
      '//evil.test',
      String.raw`/\evil.test`,
      'javascript:alert(1)',
      '',
      null,
    ]) {
      expect(safeNext(bad), String(bad)).toBe('/account');
    }
  });
});
