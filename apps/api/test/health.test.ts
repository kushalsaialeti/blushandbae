import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApi, errorOf, type TestApi } from './helpers';

let api: TestApi;
beforeAll(async () => {
  api = await createTestApi({ seed: false });
});
afterAll(async () => {
  await api.close();
});

describe('GET /api/health', () => {
  it('returns { ok: true }', async () => {
    const res = await request(api.app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it('sends security headers, allows only WEB_ORIGIN and hides the framework', async () => {
    const res = await request(api.app).get('/api/health').set('origin', 'http://localhost:3000');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBeDefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
    const other = await request(api.app).get('/api/health').set('origin', 'https://evil.example');
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('errors and CSRF', () => {
  it('returns the JSON error shape for unknown routes', async () => {
    const res = await request(api.app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'not_found', message: 'Not found.' } });
  });

  it('rejects writes without the x-bb-client header', async () => {
    const res = await request(api.app).post('/api/auth/logout');
    expect(res.status).toBe(403);
    expect(errorOf(res).code).toBe('csrf');
  });

  it('returns 400 for malformed JSON', async () => {
    const res = await request(api.app)
      .post('/api/auth/login')
      .set('x-bb-client', 'web')
      .set('content-type', 'application/json')
      .send('{"broken":');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { code: 'bad_json', message: 'Invalid JSON body.' } });
  });
});
