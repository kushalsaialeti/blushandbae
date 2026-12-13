import { describe, expect, it } from 'vitest';
import { EnvError, parseEnv } from '../src/env';
import { TEST_ENV_SOURCE, testEnv } from './helpers';

function problems(overrides: Record<string, string | undefined>): string[] {
  try {
    parseEnv({ ...TEST_ENV_SOURCE, ...overrides });
    return [];
  } catch (err: unknown) {
    if (err instanceof EnvError) return err.problems;
    throw err;
  }
}

describe('environment validation', () => {
  it('accepts a complete environment and applies defaults', () => {
    const env = testEnv({ PORT: undefined, NODE_ENV: undefined });
    expect(env.PORT).toBe(4000);
    expect(env.NODE_ENV).toBe('development');
    expect(env.PAYMENT_PROVIDER).toBe('mock');
    expect(env.EMAIL_PROVIDER).toBe('console');
  });

  it('treats empty optional values as missing', () => {
    const env = testEnv({ RAZORPAY_KEY_ID: '', SUPER_ADMIN_EMAIL: '' });
    expect(env.RAZORPAY_KEY_ID).toBeUndefined();
    expect(env.SUPER_ADMIN_EMAIL).toBeUndefined();
  });

  it('defaults DATABASE_URL to the embedded database and accepts postgres:// URLs', () => {
    expect(testEnv({ DATABASE_URL: undefined }).DATABASE_URL).toBe('pglite:./.data/pglite');
    expect(testEnv({ DATABASE_URL: 'postgres://u:p@host/db' }).DATABASE_URL).toBe(
      'postgres://u:p@host/db',
    );
    expect(problems({ DATABASE_URL: 'mysql://x' }).join()).toMatch(/postgres/);
  });

  it('refuses the embedded database in production', () => {
    const p = problems({
      NODE_ENV: 'production',
      DATABASE_URL: 'pglite:./.data/pglite',
      PAYMENT_PROVIDER: 'razorpay',
      RAZORPAY_KEY_ID: 'k',
      RAZORPAY_KEY_SECRET: 's',
      RAZORPAY_WEBHOOK_SECRET: 'w',
    });
    expect(p.join()).toMatch(/managed Postgres/);
  });

  it('rejects short or reused secrets', () => {
    expect(problems({ JWT_ACCESS_SECRET: 'short' }).join()).toMatch(/at least 32/);
    const reused = TEST_ENV_SOURCE.JWT_ACCESS_SECRET;
    expect(problems({ JWT_REFRESH_SECRET: reused }).join()).toMatch(/must be different/);
  });

  it('refuses the mock payment provider in production', () => {
    expect(problems({ NODE_ENV: 'production' }).join()).toMatch(/mock payment provider/);
  });

  it('requires all Razorpay keys when Razorpay is selected', () => {
    const p = problems({ PAYMENT_PROVIDER: 'razorpay', RAZORPAY_KEY_ID: 'rzp_test_x' });
    expect(p.join()).toMatch(/RAZORPAY_KEY_SECRET/);
    expect(p.join()).toMatch(/RAZORPAY_WEBHOOK_SECRET/);
    expect(
      problems({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgres://user:pass@db.example.com/blushandbae?sslmode=verify-full',
        TRUST_PROXY: '2',
        PAYMENT_PROVIDER: 'razorpay',
        RAZORPAY_KEY_ID: 'rzp_live_x',
        RAZORPAY_KEY_SECRET: 'secret',
        RAZORPAY_WEBHOOK_SECRET: 'whsec_0123456789abcdef',
      }),
    ).toEqual([]);
  });

  it('checks the Razorpay keys’ form and mode', () => {
    const rzp = {
      PAYMENT_PROVIDER: 'razorpay',
      RAZORPAY_KEY_ID: 'rzp_test_abc123',
      RAZORPAY_KEY_SECRET: 'secret',
      RAZORPAY_WEBHOOK_SECRET: 'whsec_0123456789abcdef',
    };
    expect(problems(rzp)).toEqual([]);
    expect(problems({ ...rzp, RAZORPAY_KEY_ID: 'abc' }).join()).toMatch(/rzp_test_ or rzp_live_/);
    expect(problems({ ...rzp, RAZORPAY_WEBHOOK_SECRET: 'short' }).join()).toMatch(
      /long random webhook secret/,
    );
    const prod = {
      ...rzp,
      NODE_ENV: 'production',
      DATABASE_URL: 'postgres://user:pass@db.example.com/blushandbae?sslmode=verify-full',
      TRUST_PROXY: '2',
    };
    expect(problems(prod).join()).toMatch(/test keys are refused in production/);
    expect(problems({ ...prod, RAZORPAY_ALLOW_TEST_KEYS: 'true' })).toEqual([]);
    expect(problems({ ...prod, RAZORPAY_KEY_ID: 'rzp_live_abc123' })).toEqual([]);
  });

  describe('production safety', () => {
    const live = {
      NODE_ENV: 'production',
      PAYMENT_PROVIDER: 'razorpay',
      RAZORPAY_KEY_ID: 'rzp_live_x',
      RAZORPAY_KEY_SECRET: 'secret',
      RAZORPAY_WEBHOOK_SECRET: 'whsec_0123456789abcdef',
      TRUST_PROXY: '2',
    };
    const remote = 'postgres://user:pass@db.example.com/blushandbae';

    it('refuses a remote database whose certificate is not verified', () => {
      expect(problems({ ...live, DATABASE_URL: remote }).join()).toMatch(/DATABASE_CA_CERT/);
      expect(problems({ ...live, DATABASE_URL: `${remote}?sslmode=disable` }).join()).toMatch(
        /sslmode=disable/,
      );
      expect(problems({ ...live, DATABASE_URL: `${remote}?sslmode=require` }).join()).toMatch(
        /DATABASE_CA_CERT/,
      );
    });

    it('accepts a verified database: CA certificate, verify-full, or a local server', () => {
      expect(
        problems({
          ...live,
          DATABASE_URL: remote,
          DATABASE_CA_CERT: '-----BEGIN CERTIFICATE-----',
        }),
      ).toEqual([]);
      expect(problems({ ...live, DATABASE_URL: `${remote}?sslmode=verify-full` })).toEqual([]);
      expect(problems({ ...live, DATABASE_URL: 'postgres://u:p@localhost/bb' })).toEqual([]);
    });

    it('requires TRUST_PROXY in production and keeps it within 0-5', () => {
      const { TRUST_PROXY: _unset, ...noProxy } = live;
      expect(
        problems({ ...noProxy, DATABASE_URL: `${remote}?sslmode=verify-full` }).join(),
      ).toMatch(/TRUST_PROXY/);
      expect(problems({ TRUST_PROXY: '9' }).join()).toMatch(/TRUST_PROXY/);
      expect(problems({ TRUST_PROXY: '' })).toEqual([]);
    });

    it('checks INTERNAL_API_SECRET length and that it differs from the token secrets', () => {
      expect(problems({ INTERNAL_API_SECRET: 'short' }).join()).toMatch(/INTERNAL_API_SECRET/);
      expect(
        problems({ INTERNAL_API_SECRET: 'test-access-secret-0000000000000000000' }).join(),
      ).toMatch(/INTERNAL_API_SECRET/);
    });
  });

  it('requires Resend credentials when Resend is selected', () => {
    expect(problems({ EMAIL_PROVIDER: 'resend' }).join()).toMatch(/RESEND_API_KEY/);
  });

  it('validates the super admin seed values when present', () => {
    expect(problems({ SUPER_ADMIN_EMAIL: 'not-an-email' })).not.toEqual([]);
    expect(problems({ SUPER_ADMIN_PASSWORD: 'short' })).not.toEqual([]);
  });
});
