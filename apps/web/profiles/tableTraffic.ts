import type { Page } from '@playwright/test';

const httpRoutes = new Set([
  '/api/auth/me', '/api/campaigns', '/api/campaigns/:id/members', '/api/campaigns/:id/messages',
  '/api/campaigns/:id/initiative', '/api/campaigns/:id/scenes', '/api/campaigns/:id/assets',
  '/api/scenes/:id/tokens', '/api/scenes/:id/layers', '/api/scenes/:id/objects', '/api/scenes/:id/fog',
  '/api/scenes/:id/player-snapshot',
  '/api/scenes/:id/geometry', '/api/scenes/:id/geometry/:id', '/api/scenes/:id/lighting',
  '/api/scenes/:id/player-view/:id/fog', '/api/assets/:id',
]);
const events = new Set([
  'campaign:join', 'scene:visibility:invalidated', 'token:move', 'token:moved', 'scene:activated',
  'scene:content:invalidated', 'campaign:members:invalidated', 'initiative:invalidated', 'geometry:changed',
]);

function safeRoute(pathname: string) {
  const template = pathname.replace(/[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}/gi, ':id');
  return httpRoutes.has(template) ? template : '/api/other';
}

function socketOperation(payload: string | Buffer) {
  if (typeof payload !== 'string') return 'binary';
  if (payload.startsWith('43')) return 'ack';
  const name = /^42\d*\["([a-z:-]{1,48})"/.exec(payload)?.[1];
  return name ? events.has(name) ? name : 'other-event' : 'transport';
}

export function auditTableTraffic(origin: string, pages: Page[]) {
  const totals: Record<string, Record<string, number>> = {};
  let phase = 'entry';
  function record(key: string) {
    const bucket = totals[phase] ??= {};
    bucket[key] = (bucket[key] ?? 0) + 1;
  }
  for (const page of pages) {
    page.on('request', request => {
      const { origin: source, pathname } = new URL(request.url());
      if (source !== origin || !pathname.startsWith('/api/')) return;
      record(`HTTP ${request.method()} ${safeRoute(pathname)}`);
    });
    page.on('websocket', socket => {
      if (new URL(socket.url()).pathname !== '/socket.io/') return;
      socket.on('framesent', frame => record(`WS sent ${socketOperation(frame.payload)}`));
      socket.on('framereceived', frame => record(`WS received ${socketOperation(frame.payload)}`));
    });
  }
  return {
    start(next: string) { phase = next; },
    serverCall(method: 'PATCH' | 'PUT' | 'GET', path: string) { record(`HTTP ${method} ${safeRoute(path)}`); },
    totals,
  };
}
