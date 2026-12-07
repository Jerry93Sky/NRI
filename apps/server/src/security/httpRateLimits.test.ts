import cookie from '@fastify/cookie';
import Fastify from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cookieName } from '../config/runtime.js';
import { registerHttpRateLimits } from './httpRateLimits.js';
import { newSessionToken, sessionQuotaSubject } from './sessionQuota.js';

const expires = () => new Date(Date.now() + 60_000);

async function fixture() {
  const app = Fastify();
  await app.register(cookie);
  await registerHttpRateLimits(app);
  app.get('/projection', () => ({ status: 'ok' }));
  app.get('/fog', { config: { httpQuota: 'fog' } }, () => ({ status: 'ok' }));
  app.post('/media', { config: { httpQuota: 'media' } }, () => ({ status: 'ok' }));
  app.post('/command', () => ({ status: 'ok' }));
  app.post('/api/auth/login', { config: { rateLimit: { max: 8, timeWindow: '15 minutes' } } }, () => ({ status: 'ok' }));
  const get = (url: string, token?: string) => app.inject({ url, cookies: token ? { [cookieName]: token } : {} });
  const post = (url: string, token?: string) => app.inject({ url, method: 'POST', cookies: token ? { [cookieName]: token } : {} });
  return { app, get, post };
}

afterEach(() => vi.unstubAllEnvs());

describe('http quotas', () => {
  it('authenticates the quota subject and shares it between sessions of one account', () => {
    const first = newSessionToken('first synthetic player', expires());
    const second = newSessionToken('first synthetic player', expires());
    const other = newSessionToken('second synthetic player', expires());
    expect(first).not.toBe(second);
    expect(sessionQuotaSubject(first)).toBeTruthy();
    expect(sessionQuotaSubject(first)).toBe(sessionQuotaSubject(second));
    expect(sessionQuotaSubject(first)).not.toBe(sessionQuotaSubject(other));
    expect(sessionQuotaSubject(newSessionToken('expired', new Date(Date.now() - 1000)))).toBeUndefined();
    const changed = first.startsWith('a') ? 'b' : 'a';
    expect(sessionQuotaSubject(changed + first.slice(1))).toBeUndefined();
    expect(sessionQuotaSubject('opaque legacy synthetic token')).toBeUndefined();
  });

  it('keeps six same-IP users independent while preserving their command and fog quotas', async () => {
    const { app, get, post } = await fixture();
    try {
      const users = Array.from({ length: 6 }, (_, index) => newSessionToken(`Player ${index}`, expires()));
      const first = users[0]!;
      for (let count = 0; count < 180; count++) expect((await get('/fog', first)).statusCode).toBe(200);
      const limited = await get('/fog', newSessionToken('Player 0', expires()));
      expect(limited.statusCode).toBe(429);
      expect(limited.json()).toEqual({ error: 'RATE_LIMITED' });
      expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
      expect((await post('/command', first)).statusCode).toBe(200);
      expect((await get('/projection', first)).statusCode).toBe(200);
      for (const token of users.slice(1)) {
        expect((await get('/fog', token)).statusCode).toBe(200);
        expect((await post('/command', token)).statusCode).toBe(200);
      }
    } finally { await app.close(); }
  });

  it('shares an aggregate per-account limit across categories without consuming another account’s quota', async () => {
    const { app, get, post } = await fixture();
    try {
      const first = newSessionToken('active player', expires());
      for (let count = 0; count < 300; count++) expect((await get('/projection', first)).statusCode).toBe(200);
      for (let count = 0; count < 120; count++) expect((await post('/command', first)).statusCode).toBe(200);
      const limited = await get('/fog', first);
      expect(limited.statusCode).toBe(429);
      expect(limited.headers['x-ratelimit-limit']).toBe('420');
      expect((await post('/media', newSessionToken('independent player', expires()))).statusCode).toBe(200);
    } finally { await app.close(); }
  });

  it('retains the IP gate for opaque credentials and the original login budget independently', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const { app, get, post } = await fixture();
    try {
      for (let count = 0; count < 120; count++) expect((await get('/projection', `legacy-${count}`)).statusCode).toBe(200);
      expect((await get('/projection')).statusCode).toBe(429);
      const signed = newSessionToken('known player', expires());
      expect((await get('/projection', signed)).statusCode).toBe(200);
      for (let count = 0; count < 8; count++) expect((await post('/api/auth/login', signed)).statusCode).toBe(200);
      expect((await post('/api/auth/login', newSessionToken('another player', expires()))).statusCode).toBe(429);
    } finally { await app.close(); }
  });
});
