import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance } from 'fastify';
import { quotaUserId } from './access.js';

export function bucket(method: string, route: string) {
  if (route.startsWith('/api/auth/')) return 'auth';
  if (/\/(members|invites|invitations|rules-lock|admin)(\/|$)/.test(route)) return 'administration';
  if (/\/(fog|preview|player-view|vision)(\/|$)/.test(route)) return 'visibility';
  if (/\/(assets|image)(\/|$)/.test(route)) return 'images';
  if (method !== 'GET' && method !== 'HEAD') return 'commands';
  if (route.includes('/scenes')) return 'scene';
  return 'reads';
}

export async function installHttpLimits(app: FastifyInstance, max: number) {
  // Explicit route limits (including login and registration) retain their IP keys.
  await app.register(rateLimit, { global: false, max, timeWindow: '1 minute' });
  const network = app.createRateLimit({ max: max * 8 });
  const personal = app.createRateLimit({
    max,
    keyGenerator: async request => {
      const route = request.routeOptions.url ?? '';
      const group = bucket(request.method, route);
      const user = group === 'auth' || !route.startsWith('/api/') ? null : await quotaUserId(request);
      return user ? group + ':' + user : 'ip:' + request.ip;
    },
  });
  app.addHook('onRequest', async (request, reply) => {
    // Bound traffic before any session lookup, including forged cookies.
    for (const limit of [network, personal]) {
      const result = await limit(request);
      if (!result.isAllowed && result.isExceeded) {
        return reply.header('retry-after', Math.max(1, result.ttlInSeconds)).code(429).send({ error: 'RATE_LIMITED' });
      }
    }
  });
}
