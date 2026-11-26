import { describe, expect, it } from 'vitest';
import { pgPoolConfig } from './client';

const SUPABASE =
  'postgresql://postgres.abcd:secret@aws-0-ap-south-1.pooler.supabase.com:5432/postgres?sslmode=require';

describe('postgres connection settings', () => {
  it('encrypts a Supabase connection, and verifies the server when the CA is given', () => {
    const plain = pgPoolConfig(SUPABASE);
    expect(plain.ssl).toEqual({ rejectUnauthorized: false });
    // sslmode is handled here, not by the driver (which would treat "require" as verify-full).
    expect(plain.connectionString).not.toContain('sslmode');
    expect(plain.connectionString).toContain('pooler.supabase.com:5432/postgres');

    const pem = '-----BEGIN CERTIFICATE-----\\nABC\\n-----END CERTIFICATE-----';
    const verified = pgPoolConfig(SUPABASE, { caCert: pem, poolMax: 5 });
    expect(verified.ssl).toEqual({
      ca: '-----BEGIN CERTIFICATE-----\nABC\n-----END CERTIFICATE-----',
      rejectUnauthorized: true,
    });
    expect(verified.max).toBe(5);
  });

  it('verifies public-CA hosts on request and leaves a local server alone', () => {
    expect(pgPoolConfig('postgres://u:p@ep-x.neon.tech/db?sslmode=verify-full').ssl).toEqual({
      rejectUnauthorized: true,
    });
    expect(pgPoolConfig('postgres://u:p@localhost:5432/db').ssl).toBe(false);
    expect(pgPoolConfig('postgres://u:p@db.example.com/db?sslmode=disable').ssl).toBe(false);
  });
});
