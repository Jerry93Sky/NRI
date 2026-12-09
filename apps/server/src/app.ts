import Fastify, { LogController } from 'fastify';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import { constants } from 'node:fs';
import { access, mkdir } from 'node:fs/promises';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import type { Duplex } from 'node:stream';
import { httpRequestsPerMinute, isProduction, sessionSecret, trustProxy, uploadDirectory, webOrigins } from './config/runtime.js';
import { pool } from './db/index.js';
import { registerRealtime } from './realtime/register.js';
import { registerAuthRoutes } from './modules/auth/routes.js';
import { registerCampaignRoutes } from './modules/campaigns/routes.js';
import { registerCharacterRoutes } from './modules/characters/routes.js';
import { registerMembershipRoutes } from './modules/memberships/routes.js';
import { registerChatRoutes } from './modules/chat/routes.js';
import { registerInitiativeRoutes } from './modules/initiative/routes.js';
import { registerStairRoutes } from './modules/scenes/stairs.js';
import { registerSceneRoutes } from './modules/scenes/routes.js';
import { registerItemStudioRoutes } from './modules/item-studio/routes.js';
import { registerInventoryRoutes } from './modules/inventory/routes.js';
import { registerItemExchangeRoutes } from './modules/item-exchange/routes.js';
import { registerMasterStudioRoutes } from './modules/master-studio/routes.js';
import { registerAdventureRoutes } from './modules/adventures/routes.js';
import { registerCampaignAdventureRoutes } from './modules/campaign-adventures/routes.js';
import { registerMapStudioRoutes } from './modules/map-studio/routes.js';
import { registerGeometryRoutes } from './modules/geometry/routes.js';
import { registerLightingRoutes } from './modules/geometry/lightingRoutes.js';
import { registerPlayerView } from './modules/visibility/preview.js';
import { registerFogRoutes } from './modules/fog/routes.js';
import { registerSceneContentRoutes } from './modules/scene-content/routes.js';
import { registerAssetRoutes } from './modules/assets/routes.js';
import { registerTokenRoutes } from './modules/tokens/routes.js';
import { errorCategory, operationalLogOptions } from './security/logging.js';

export async function createApp() {
  await mkdir(uploadDirectory, { recursive: true });
  const app = Fastify({
    logger: { level: process.env.LOG_LEVEL ?? 'info', ...operationalLogOptions },
    requestIdHeader: false,
    logController: new LogController({ disableRequestLogging: true }),
    bodyLimit: 64 * 1024,
    trustProxy,
  });
  let requestCount = 0;
  let failedRequests = 0;
  let shuttingDown = false;
  await app.register(cookie);
  await app.register(rateLimit, { global: true, max: httpRequestsPerMinute, timeWindow: '1 minute' });
  await app.register(import('@fastify/multipart'), { limits: { files: 12, fileSize: 12 * 1024 * 1024, fields: 0, parts: 12 } });
  if (!isProduction && sessionSecret.length < 24) app.log.warn('Set a unique SESSION_SECRET in .env before local use.');
  app.setErrorHandler((error, request, reply) => {
    const status = (error as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) request.log.error({ route: request.routeOptions.url, category: errorCategory(error) }, 'Request failed');
    const code = status >= 500 ? 'INTERNAL_ERROR' : status === 429 ? 'RATE_LIMITED' : (error as { code?: string }).code ?? 'INVALID';
    reply.code(status).send({ error: code });
  });
  app.addHook('onResponse', async (request, reply) => {
    requestCount++;
    if (reply.statusCode >= 500) failedRequests++;
    request.log.info({ method: request.method, route: request.routeOptions.url, statusCode: reply.statusCode, elapsedMs: reply.elapsedTime }, 'Request completed');
  });
  app.addHook('onRequest', async (request, reply) => {
    const origin = request.headers.origin;
    if (origin && !webOrigins.includes(origin)) return reply.code(403).send({ error: 'ORIGIN_REJECTED' });
  });

  app.get('/api/health', async () => ({ status: 'ok' }));
  app.get('/api/ready', async (_request, reply) => {
    if (shuttingDown) return reply.code(503).send({ status: 'not_ready' });
    try {
      await Promise.all([pool.query('select 1 from campaigns limit 0'), access(uploadDirectory, constants.W_OK)]);
      return { status: 'ready' };
    }
    catch { return reply.code(503).send({ status: 'not_ready' }); }
  });
  const upgradedConnections = new Set<Duplex>();
  app.server.on('upgrade', (_request, socket) => {
    upgradedConnections.add(socket);
    socket.once('close', () => upgradedConnections.delete(socket));
  });
  const io = registerRealtime(app.server, app.log);
  const loopDelay = monitorEventLoopDelay({ resolution: 20 });
  loopDelay.enable();
  app.get('/api/metrics', async (request, reply) => {
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress ?? '')) {
      return reply.code(404).send({ error: 'NOT_FOUND' });
    }
    return {
      uptimeSeconds: process.uptime(),
      residentBytes: process.memoryUsage.rss(),
      cpu: process.cpuUsage(),
      httpRequests: requestCount,
      httpFailures: failedRequests,
      connectedSockets: io.sockets.sockets.size,
      databasePool: { total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount },
      assetProcessing: { ...assetProcessing(), loopP95Ms: +(loopDelay.percentile(95) / 1e6).toFixed(2) },
    };
  });
  registerAuthRoutes(app, io);
  registerCampaignRoutes(app, io);
  registerMembershipRoutes(app, io);
  await app.register((scope) => registerCharacterRoutes(scope, io));
  registerChatRoutes(app);
  registerInitiativeRoutes(app, io);
  registerSceneRoutes(app, io);
  registerStairRoutes(app, io);
  registerMapStudioRoutes(app);
  await app.register(async scope => { registerItemStudioRoutes(scope); });
  await app.register(async scope => { registerInventoryRoutes(scope, io); });
  await app.register(async scope => { registerItemExchangeRoutes(scope, io); });
  registerMasterStudioRoutes(app);
  registerAdventureRoutes(app);
  registerCampaignAdventureRoutes(app, io);
  registerGeometryRoutes(app, io);
  registerLightingRoutes(app, io);
  registerFogRoutes(app, io);
  registerPlayerView(app);
  registerSceneContentRoutes(app, io);
  const assetProcessing = registerAssetRoutes(app, io);
  registerTokenRoutes(app, io);

  const logIdleDatabaseError = (error: Error) => app.log.warn({ category: errorCategory(error) }, 'Idle database connection failed');
  pool.on('error', logIdleDatabaseError);

  let closeUpgrades: NodeJS.Timeout | undefined;
  app.addHook('preClose', async () => {
    shuttingDown = true;
    io.engine.close();
    // A peer may never acknowledge the WebSocket close frame. Drain ordinary HTTP separately.
    closeUpgrades = setTimeout(() => {
      for (const socket of upgradedConnections) socket.destroy();
    }, 5000).unref();
  });
  app.addHook('onClose', async () => {
    clearTimeout(closeUpgrades);
    loopDelay.disable();
    try { await pool.end(); }
    finally { pool.off('error', logIdleDatabaseError); }
  });
  return app;
}
