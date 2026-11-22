/**
 * Zod-validated environment. The API refuses to start with a missing or unsafe configuration.
 * Every variable is documented in .env.example at the repo root.
 */
import { z } from 'zod';

const secret = (name: string) =>
  z
    .string({ message: `${name} is required.` })
    .min(32, { message: `${name} must be at least 32 characters (use \`openssl rand -hex 32\`).` });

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
    }
    if (env.NODE_ENV === 'production' && env.DATABASE_URL.startsWith('pglite:')) {
      ctx.addIssue({
        code: 'custom',
        path: ['DATABASE_URL'],
        message: 'Production needs a managed Postgres (postgres://…), not the embedded database.',
      });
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
