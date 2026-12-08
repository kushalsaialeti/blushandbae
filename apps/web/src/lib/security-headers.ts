/**
 * Security headers for every page (section 12): a Content Security Policy that allows only what
 * the shop uses (Razorpay Checkout, Cloudinary uploads, images and videos, and Google Analytics when an ID
 * is set), plus clickjacking, sniffing, referrer and permission rules.
 *
 * Next.js renders inline bootstrap scripts; allowing them by nonce would make every page dynamic
 * (no static caching), so the policy allows inline scripts but no other origins and no eval in
 * production. Everything else stays strict.
 */
export interface HeaderOptions {
  dev: boolean;
  analytics: boolean;
  /** 'self' only for the draft preview, which the page builder shows in a frame. */
  framing?: 'none' | 'self';
}

export function contentSecurityPolicy({ dev, analytics, framing = 'none' }: HeaderOptions): string {
  const ga = analytics
    ? [
        'https://www.googletagmanager.com',
        'https://*.google-analytics.com',
        'https://*.analytics.google.com',
      ]
    : [];
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': [
      "'self'",
      "'unsafe-inline'",
      ...(dev ? ["'unsafe-eval'"] : []),
      'https://checkout.razorpay.com',
      ...ga,
    ],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': [
      "'self'",
      'data:',
      'blob:',
      'https://res.cloudinary.com',
      'https://cdn.razorpay.com',
      ...ga,
    ],
    // Product videos stream from Cloudinary.
    'media-src': ["'self'", 'https://res.cloudinary.com'],
    'font-src': ["'self'", 'data:'],
    'connect-src': [
      "'self'",
      ...(dev ? ['ws:', 'wss:'] : []),
      'https://api.razorpay.com',
      'https://lumberjack.razorpay.com',
      'https://api.cloudinary.com',
      ...ga,
    ],
    // 'self' for the page builder's preview frame (only /api/admin/preview/* agrees to be framed).
    'frame-src': ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com'],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': [framing === 'self' ? "'self'" : "'none'"],
  };
  const csp = Object.entries(directives).map(([k, v]) => `${k} ${v.join(' ')}`);
  if (!dev) csp.push('upgrade-insecure-requests');
  return csp.join('; ');
}

export function securityHeaders(options: HeaderOptions): { key: string; value: string }[] {
  return [
    { key: 'Content-Security-Policy', value: contentSecurityPolicy(options) },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: options.framing === 'self' ? 'SAMEORIGIN' : 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    {
      key: 'Permissions-Policy',
      value: 'camera=(), microphone=(), geolocation=(), payment=(self "https://api.razorpay.com")',
    },
    ...(options.dev
      ? []
      : [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]),
  ];
}

/**
 * Extra headers for the draft preview (/api/admin/preview/*): the builder may frame it (same origin only), and a draft is
 * never indexed or stored by a cache.
 */
export function previewHeaders(options: HeaderOptions): { key: string; value: string }[] {
  return [
    ...securityHeaders({ ...options, framing: 'self' }).filter(
      (h) => h.key === 'Content-Security-Policy' || h.key === 'X-Frame-Options',
    ),
    { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
    { key: 'Cache-Control', value: 'private, no-store' },
  ];
}
