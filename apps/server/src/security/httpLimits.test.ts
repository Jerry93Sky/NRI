import Fastify from 'fastify';
import { expect, test, vi } from 'vitest';
import { installHttpLimits } from './httpLimits.js';

vi.mock('./access.js', () => ({
  quotaUserId: async (req: { headers: Record<string, string> }) =>
    ({ one: 'alice', two: 'alice', three: 'bob' } as Record<string, string>)[req.headers.cookie ?? ''],
}));

test('sessions share the user budget, not the table or unrelated operations', async () => {
  const app = Fastify();
  await installHttpLimits(app, 2);
  const scene = '/api/scenes/a/';
  const paths = [scene + 'stairs', scene + 'objects', scene + 'fog', '/api/assets/1', '/api/campaigns', '/api/invitations'];
  for (const url of paths) app.get(url, async () => 'ok');
  app.post('/api/tokens', async () => 'created');
  app.post('/api/auth/login', {config:{rateLimit:{max:1}}}, async () => 'login');
  const get = (url: string, cookie = 'one') => app.inject({ url, headers: {cookie} });
  try {
    expect((await get(scene + 'stairs')).statusCode).toBe(200);
    expect((await get(scene + 'objects', 'two')).statusCode).toBe(200);
    const limited = await get(scene + 'stairs');
    expect(limited.statusCode).toBe(429);
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    expect((await get(scene + 'stairs', 'three')).statusCode).toBe(200);
    for (const url of paths.slice(2)) expect((await get(url)).statusCode).toBe(200);
    expect((await app.inject({method:'POST',url:'/api/tokens',headers:{cookie:'one'}})).statusCode).toBe(200);
    for (const status of [200,429]) {
      expect((await app.inject({method:'POST',url:'/api/auth/login'})).statusCode).toBe(status);
    }
    expect((await get(scene + 'stairs', 'bad-cookie')).statusCode).toBe(429);
    for (let i=0; i<4; i++) await get(scene + 'stairs', 'bad-' + i);
    expect((await get('/api/assets/1','three')).statusCode).toBe(429);
  } finally { await app.close(); }
});
