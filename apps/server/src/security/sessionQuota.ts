import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { sessionSecret } from '../config/runtime.js';

const signingKey = sessionSecret.length >= 32 ? sessionSecret : randomBytes(32);
const tokenPattern = /^([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{43})\.(\d{10})\.([A-Za-z0-9_-]{43})$/;

function mac(purpose: string, value: string) {
  return createHmac('sha256', signingKey).update(purpose).update('\0').update(value).digest('base64url');
}

export function newSessionToken(userId: string, expiresAt: Date) {
  const subject = mac('session-quota-subject-v1', userId);
  const body = `${randomBytes(32).toString('base64url')}.${subject}.${Math.floor(expiresAt.getTime() / 1000)}`;
  return `${body}.${mac('session-quota-token-v1', body)}`;
}

// The proof only selects a rate bucket. Every route still checks the current session and its permissions.
export function sessionQuotaSubject(token?: string) {
  if (!token || token.length !== 142) return;
  const match = tokenPattern.exec(token);
  if (!match || Number(match[3]) * 1000 <= Date.now()) return;
  const expected = mac('session-quota-token-v1', token.slice(0, token.lastIndexOf('.')));
  if (timingSafeEqual(Buffer.from(match[4]!), Buffer.from(expected))) return match[2];
}
