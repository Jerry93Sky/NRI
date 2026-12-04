import type { FastifyRequest } from 'fastify';
import type { z } from 'zod';
import { characterIdSchema } from '@nri/contracts/character-persistence';
import { cookieName } from '../../config/runtime.js';
import { digest } from '../../security/access.js';
import { operationRequestId } from '../../security/operationReceipts.js';
import { fail } from './persistence.js';

export function parse<T>(schema: z.ZodType<T>, value: unknown) {
  const parsed = schema.safeParse(value);
  if (!parsed.success) fail(400, 'INVALID_REQUEST');
  return parsed.data;
}

export function actor(request: FastifyRequest) {
  const cookie = request.cookies[cookieName];
  if (!cookie) fail(401, 'UNAUTHENTICATED');
  return digest(cookie);
}

export function param(request: FastifyRequest, name: string) {
  return parse(characterIdSchema, (request.params as Record<string, unknown>)[name]);
}

export function command(request: FastifyRequest) {
  const key = operationRequestId(request.headers['idempotency-key']);
  if (!key || key === 'invalid') fail(400, 'INVALID_REQUEST');
  return key;
}
