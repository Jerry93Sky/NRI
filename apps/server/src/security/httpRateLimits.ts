import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { cookieName } from '../config/runtime.js';
import { sessionQuotaSubject } from './sessionQuota.js';

const limits = { projection: 300, command: 160, media: 12, fog: 180, administration: 30 } as const;
type TrafficClass = keyof typeof limits;

declare module 'fastify' {
  interface FastifyContextConfig {
    httpQuota?: TrafficClass;
  }
}

function category(request: FastifyRequest): TrafficClass {
  return request.routeOptions.config.httpQuota ??
    (request.method === 'GET' || request.method === 'HEAD' ? 'projection' : 'command');
}

function credentialRoute(request: FastifyRequest) {
  return request.method === 'POST' && ['/api/auth/register', '/api/auth/login'].includes(request.routeOptions.url ?? '');
}

type Decision = Awaited<ReturnType<ReturnType<FastifyInstance['createRateLimit']>>>;

function quotaHeaders(reply: FastifyReply, decision: Decision) {
  if (decision.isAllowed) return;
  reply.header('X-RateLimit-Limit', decision.max);
  reply.header('X-RateLimit-Remaining', decision.remaining);
  reply.header('X-RateLimit-Reset', decision.ttlInSeconds);
}

function limited(reply: FastifyReply, decision: Decision) {
  if (decision.isAllowed || !decision.isExceeded) return false;
  quotaHeaders(reply, decision);
  reply.header('Retry-After', Math.max(1, decision.ttlInSeconds)).code(429).send({ error: 'RATE_LIMITED' });
  return true;
}

export async function registerHttpRateLimits(app: FastifyInstance) {
  const anonymousMax = process.env.NODE_ENV === 'test' ? 500 : 120;
  const knownSubjects = new WeakMap<FastifyRequest, string>();
  const keyForIp = (request: FastifyRequest) => rateLimit.normalizeIP(request.ip);
  const keyForSubject = (request: FastifyRequest) => knownSubjects.get(request) ?? keyForIp(request);
  await app.register(rateLimit, { global: false, keyGenerator: keyForSubject, timeWindow: '1 minute' });

  const anonymous = app.createRateLimit({ max: anonymousMax, keyGenerator: keyForIp });
  const account = app.createRateLimit({ max: 420, keyGenerator: keyForSubject });
  const byCategory = app.createRateLimit({ max: request => limits[category(request)],
    keyGenerator: request => `${category(request)}:${keyForSubject(request)}` });
  const sharedIp = app.createRateLimit({ max: 5040, keyGenerator: keyForIp });

  app.addHook('onRequest', async (request, reply) => {
    // Login and registration keep their separate, stricter route limits per IP.
    if (credentialRoute(request)) return;
    const subject = sessionQuotaSubject(request.cookies[cookieName]);
    if (!subject) {
      const decision = await anonymous(request);
      if (!limited(reply, decision)) quotaHeaders(reply, decision);
      return;
    }
    knownSubjects.set(request, subject);
    const traffic = await byCategory(request);
    if (limited(reply, traffic)) return;
    if (limited(reply, await account(request))) return;
    if (limited(reply, await sharedIp(request))) return;
    quotaHeaders(reply, traffic);
  });
}
