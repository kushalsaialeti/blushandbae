import { describe, expect, it } from 'vitest';
import { ecommerceOf } from './analytics';
import { contentSecurityPolicy, securityHeaders } from './security-headers';

describe('analytics payloads', () => {
  it('use the GA4 ecommerce shape in rupees, with no personal data', () => {
    const e = ecommerceOf({
      name: 'purchase',
      transactionId: 'BB10001',
      value: 72_700,
      shipping: 7_900,
      items: [{ item_id: 'p1', item_name: 'Bunny Plush Bag Charm', price: 349, quantity: 2 }],
    });
    expect(e).toEqual({
      currency: 'INR',
      value: 727,
      transaction_id: 'BB10001',
      shipping: 79,
      items: [{ item_id: 'p1', item_name: 'Bunny Plush Bag Charm', price: 349, quantity: 2 }],
    });
    expect(JSON.stringify(e)).not.toMatch(/@|phone|email|address/i);
  });
});

describe('security headers', () => {
  it('allow Razorpay and Cloudinary, refuse framing and plugins, and drop eval in production', () => {
    const csp = contentSecurityPolicy({ dev: false, analytics: false });
    expect(csp).toContain('https://checkout.razorpay.com');
    expect(csp).toContain(
      "frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com",
    );
    expect(csp).toContain('img-src');
    expect(csp).toContain('https://res.cloudinary.com');
    expect(csp).toContain("media-src 'self' https://res.cloudinary.com");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).not.toContain('googletagmanager');
    expect(contentSecurityPolicy({ dev: false, analytics: true })).toContain(
      'https://www.googletagmanager.com',
    );
    expect(contentSecurityPolicy({ dev: true, analytics: false })).toContain("'unsafe-eval'");
    const prod = securityHeaders({ dev: false, analytics: false }).map((h) => h.key);
    expect(prod).toEqual(
      expect.arrayContaining(['Strict-Transport-Security', 'X-Content-Type-Options']),
    );
    expect(securityHeaders({ dev: true, analytics: false }).map((h) => h.key)).not.toContain(
      'Strict-Transport-Security',
    );
  });
});
