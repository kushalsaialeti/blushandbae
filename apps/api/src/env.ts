/**
 * Zod-validated environment. The API refuses to start with a missing or unsafe configuration.
 * Every variable is documented in .env.example at the repo root.
 */
import { z } from 'zod';

const secret = (name: string) =>
  z
    .string({ message: `${name} is required.` })
    .min(32, { message: `${name} must be at least 32 characters (use \`openssl rand -hex 32\`).` });

/** Empty or unset → undefined; otherwise a whole number in [min, max]. */
const optionalInt = (min: number, max: number) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce.number().int().min(min).max(max).optional(),
  );

/** Razorpay key mode from the key id; null when it isn't a Razorpay key. */
export function razorpayMode(keyId: string | undefined): 'test' | 'live' | null {
  if (!keyId) return null;
  if (/^rzp_test_[A-Za-z0-9]+$/.test(keyId)) return 'test';
  if (/^rzp_live_[A-Za-z0-9]+$/.test(keyId)) return 'live';
  return null;
}

/** True when a postgres:// URL points at this machine. */
function isLocalDatabase(url: string): boolean {
  try {
    return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** The sslmode query parameter of a postgres:// URL, if any. */
function sslModeOf(url: string): string | null {
  try {
    return new URL(url).searchParams.get('sslmode');
  } catch {
    return null;
  }
}

const optionalString = z
  .string()
  .trim()
  .transform((v) => (v === '' ? undefined : v))
  .optional();

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),

    /**
     * `postgres://…` for a managed Postgres (Neon etc.), or the embedded database (no Docker):
     * `pglite:./.data/pglite` (a folder, kept between runs) or `pglite:memory` (tests).
     */
    DATABASE_URL: z
      .string()
      .trim()
      .default('pglite:./.data/pglite')
      .pipe(
        z.string().regex(/^(?:postgres(?:ql)?:\/\/|pglite:)/, {
          message: 'DATABASE_URL must be a postgres:// URL or pglite:<folder|memory>.',
        }),
      ),
    /** PEM of the database's CA certificate (Supabase), so the server is verified. Optional. */
    DATABASE_CA_CERT: optionalString,
    /** Connections the API keeps open (Supabase free: keep it small). */
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
    /**
     * How many proxies sit in front of the API (each adds one X-Forwarded-For entry), so rate
     * limits see the shopper's real IP. Storefront on Vercel proxying /api to an API host behind
     * its own load balancer (Render, Railway, Fly): 2. API reached directly: 0. Required in
     * production; 1 elsewhere.
     */
    TRUST_PROXY: optionalInt(0, 5),
    /**
     * Shared with the web app: its server-side page renders send it in `x-bb-internal`, so they
     * don't count against one visitor's rate limit. Optional; set the same value in both apps.
     */
    INTERNAL_API_SECRET: optionalString.pipe(
      z
        .string()
        .min(32, { message: 'INTERNAL_API_SECRET must be at least 32 characters.' })
        .optional(),
    ),
    WEB_ORIGIN: z.url({ message: 'WEB_ORIGIN must be a URL such as http://localhost:3000.' }),

    JWT_ACCESS_SECRET: secret('JWT_ACCESS_SECRET'),
    JWT_REFRESH_SECRET: secret('JWT_REFRESH_SECRET'),
    ADMIN_JWT_ACCESS_SECRET: secret('ADMIN_JWT_ACCESS_SECRET'),
    ADMIN_JWT_REFRESH_SECRET: secret('ADMIN_JWT_REFRESH_SECRET'),
    ORDER_TOKEN_SECRET: secret('ORDER_TOKEN_SECRET'),

    /** Used only by `pnpm db:seed` to create the one super admin. */
    SUPER_ADMIN_EMAIL: optionalString.pipe(z.email().optional()),
    SUPER_ADMIN_PASSWORD: optionalString.pipe(z.string().min(12).optional()),

    PAYMENT_PROVIDER: z.enum(['mock', 'razorpay']).default('mock'),
    RAZORPAY_KEY_ID: optionalString,
    RAZORPAY_KEY_SECRET: optionalString,
    RAZORPAY_WEBHOOK_SECRET: optionalString,
    /**
     * Production refuses Razorpay test keys (test payments would confirm real orders) unless this
     * is true, e.g. for a trial run on the deployed site before switching to live keys.
     */
    RAZORPAY_ALLOW_TEST_KEYS: z
      .enum(['true', 'false', ''])
      .default('false')
      .transform((v) => v === 'true'),

    /**
     * Google sign-in (OAuth client of type "Web application"). Authorised redirect URI:
     * <WEB_ORIGIN>/api/auth/google/callback. Both empty: Google sign-in is unavailable.
     */
    GOOGLE_CLIENT_ID: optionalString,
    GOOGLE_CLIENT_SECRET: optionalString,

    /**
     * Who sends phone sign-in codes. console: printed in the API log (development only; refused
     * for shoppers in production). whatsapp: a WhatsApp Business authentication template with a
     * copy-code button, through Meta's Cloud API.
     */
    OTP_PROVIDER: z.enum(['console', 'whatsapp']).default('console'),
    WHATSAPP_ACCESS_TOKEN: optionalString,
    WHATSAPP_PHONE_NUMBER_ID: optionalString,
    /** Name of the approved authentication template (category AUTHENTICATION, copy-code button). */
    WHATSAPP_OTP_TEMPLATE: optionalString,
    WHATSAPP_OTP_LANGUAGE: z.string().trim().min(2).max(10).default('en'),
    WHATSAPP_API_VERSION: z
      .string()
      .trim()
      .regex(/^v\d+\.\d+$/, { message: 'WHATSAPP_API_VERSION looks like v23.0.' })
      .default('v23.0'),

    CLOUDINARY_CLOUD_NAME: optionalString,
    CLOUDINARY_API_KEY: optionalString,
    CLOUDINARY_API_SECRET: optionalString,

    /**
     * City/state lookup for the checkout pincode field (India Post's public API). Empty turns it
     * off; shoppers then type city and state themselves.
     */
    PINCODE_LOOKUP_URL: z
      .string()
      .trim()
      .default('https://api.postalpincode.in/pincode/')
      .pipe(z.union([z.literal(''), z.url({ protocol: /^https$/ })])),

    /** End-to-end test hooks (/api/test-hooks). Only for Playwright; refused in production. */
    E2E_TEST_HOOKS: z
      .enum(['true', 'false', ''])
      .default('false')
      .transform((v) => v === 'true'),

    EMAIL_PROVIDER: z.enum(['console', 'resend']).default('console'),
    RESEND_API_KEY: optionalString,
    EMAIL_FROM: optionalString,
  })
  .superRefine((env, ctx) => {
    const jwt = [
      env.JWT_ACCESS_SECRET,
      env.JWT_REFRESH_SECRET,
      env.ADMIN_JWT_ACCESS_SECRET,
      env.ADMIN_JWT_REFRESH_SECRET,
      env.ORDER_TOKEN_SECRET,
    ];
    if (new Set(jwt).size !== jwt.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_ACCESS_SECRET'],
        message: 'Every token secret must be different.',
      });
    }

    if (env.PAYMENT_PROVIDER === 'razorpay') {
      for (const key of [
        'RAZORPAY_KEY_ID',
        'RAZORPAY_KEY_SECRET',
        'RAZORPAY_WEBHOOK_SECRET',
      ] as const) {
        if (!env[key]) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `${key} is required for Razorpay.`,
          });
        }
      }
      const mode = razorpayMode(env.RAZORPAY_KEY_ID);
      if (env.RAZORPAY_KEY_ID && mode === null) {
        ctx.addIssue({
          code: 'custom',
          path: ['RAZORPAY_KEY_ID'],
          message: 'RAZORPAY_KEY_ID must start with rzp_test_ or rzp_live_ (Razorpay → API keys).',
        });
      }
      if (env.NODE_ENV === 'production' && mode === 'test' && !env.RAZORPAY_ALLOW_TEST_KEYS) {
        ctx.addIssue({
          code: 'custom',
          path: ['RAZORPAY_KEY_ID'],
          message:
            'Razorpay test keys are refused in production: test payments would confirm real orders. Use live keys, or set RAZORPAY_ALLOW_TEST_KEYS=true for a trial run.',
        });
      }
      if (env.RAZORPAY_WEBHOOK_SECRET && env.RAZORPAY_WEBHOOK_SECRET.length < 16) {
        ctx.addIssue({
          code: 'custom',
          path: ['RAZORPAY_WEBHOOK_SECRET'],
          message:
            'Use a long random webhook secret (at least 16 characters, e.g. openssl rand -hex 24).',
        });
      }
    }
    if (Boolean(env.GOOGLE_CLIENT_ID) !== Boolean(env.GOOGLE_CLIENT_SECRET)) {
      ctx.addIssue({
        code: 'custom',
        path: ['GOOGLE_CLIENT_SECRET'],
        message: 'Set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or neither.',
      });
    }
    if (env.OTP_PROVIDER === 'whatsapp') {
      for (const key of [
        'WHATSAPP_ACCESS_TOKEN',
        'WHATSAPP_PHONE_NUMBER_ID',
        'WHATSAPP_OTP_TEMPLATE',
      ] as const) {
        if (!env[key]) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `${key} is required when OTP_PROVIDER=whatsapp.`,
          });
        }
      }
    }
    if (env.NODE_ENV === 'production' && env.DATABASE_URL.startsWith('pglite:')) {
      ctx.addIssue({
        code: 'custom',
        path: ['DATABASE_URL'],
        message: 'Production needs a managed Postgres (postgres://…), not the embedded database.',
      });
    }
    if (env.NODE_ENV === 'production' && env.TRUST_PROXY === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['TRUST_PROXY'],
        message:
          'Set TRUST_PROXY to the number of proxies in front of the API (see .env.example), so rate limits see real visitor IPs.',
      });
    }
    // An encrypted connection whose certificate isn't checked can be intercepted: production
    // must verify the database server (Supabase: DATABASE_CA_CERT).
    if (
      env.NODE_ENV === 'production' &&
      !env.DATABASE_URL.startsWith('pglite:') &&
      !isLocalDatabase(env.DATABASE_URL)
    ) {
      const mode = sslModeOf(env.DATABASE_URL);
      if (mode === 'disable') {
        ctx.addIssue({
          code: 'custom',
          path: ['DATABASE_URL'],
          message: 'sslmode=disable is not allowed for a remote database in production.',
        });
      } else if (!env.DATABASE_CA_CERT && mode !== 'verify-full' && mode !== 'verify-ca') {
        ctx.addIssue({
          code: 'custom',
          path: ['DATABASE_CA_CERT'],
          message:
            'Production must verify the database certificate: set DATABASE_CA_CERT (Supabase) or add sslmode=verify-full to DATABASE_URL.',
        });
      }
    }
    if (env.INTERNAL_API_SECRET) {
      const tokenSecrets = [
        env.JWT_ACCESS_SECRET,
        env.JWT_REFRESH_SECRET,
        env.ADMIN_JWT_ACCESS_SECRET,
        env.ADMIN_JWT_REFRESH_SECRET,
        env.ORDER_TOKEN_SECRET,
      ];
      if (tokenSecrets.includes(env.INTERNAL_API_SECRET)) {
        ctx.addIssue({
          code: 'custom',
          path: ['INTERNAL_API_SECRET'],
          message: 'INTERNAL_API_SECRET must differ from the token secrets.',
        });
      }
    }
    if (env.NODE_ENV === 'production' && env.PAYMENT_PROVIDER === 'mock') {
      ctx.addIssue({
        code: 'custom',
        path: ['PAYMENT_PROVIDER'],
        message: 'The mock payment provider is not allowed in production.',
      });
    }
    if (env.NODE_ENV === 'production' && env.E2E_TEST_HOOKS) {
      ctx.addIssue({
        code: 'custom',
        path: ['E2E_TEST_HOOKS'],
        message: 'Test hooks are not allowed in production.',
      });
    }
    if (env.EMAIL_PROVIDER === 'resend' && (!env.RESEND_API_KEY || !env.EMAIL_FROM)) {
      ctx.addIssue({
        code: 'custom',
        path: ['RESEND_API_KEY'],
        message: 'RESEND_API_KEY and EMAIL_FROM are required when EMAIL_PROVIDER=resend.',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export class EnvError extends Error {
  constructor(readonly problems: string[]) {
    super(`Invalid environment:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'EnvError';
  }
}

/** Parses an environment object (process.env in production, a literal in tests). */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new EnvError(
      result.error.issues.map((i) => `${i.path.join('.') || 'env'}: ${i.message}`),
    );
  }
  return result.data;
}
