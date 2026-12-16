import { interact,publishEnvironment } from './environment.js';
import { RulesFault } from '../rulesets/packages.js';
import { environmentCommand } from '@nri/contracts/spatial';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Server } from 'socket.io';
import { z } from 'zod';
import { idSchema } from '@nri/contracts';
import { createObstacleCommandSchema, cutWallOpeningSchema, deleteObstacleSchema, geometryHistorySchema, moveWallGroupSchema,
  updateMovementPolicySchema, updateObstacleSchema, updateVisibilityPolicySchema } from '@nri/contracts/geometry';
import { studioSchema } from '@nri/contracts/spatial';
import { readSpatial } from './spatial.js';
import { cookieName, spatialDemoCampaignId } from '../../config/runtime.js';
import { withSceneAudience } from '../../realtime/campaignAudience.js';
import { digest, parseBody } from '../../security/access.js';
import { operationRequestId } from '../../security/operationReceipts.js';
import { registerPlayerDoorRoutes } from './playerDoors.js';
import { applyObstacleCommand, readSceneGeometry, setObstacleMovementPolicy, setTacticalVisibilityPolicy } from './service.js';

const base = '/api/scenes/:sceneId/geometry';
const obstaclePath = `${base}/:obstacleId`;
const sceneParams = z.object({ sceneId: idSchema });
const obstacleParams = sceneParams.extend({ obstacleId: idSchema });
const statuses = { UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, CONFLICT: 409, RESULT_UNAVAILABLE: 409,
  GEOMETRY_OUT_OF_BOUNDS: 400, INVALID_WALL_OPENING: 400, CONNECTED_OPENING: 409, GEOMETRY_HISTORY_EMPTY: 409, GEOMETRY_GROUP_JUNCTION: 409 };

export function registerGeometryRoutes(app: FastifyInstance, io: Server) {
  function publish(campaignId: string, sceneId: string, request: FastifyRequest, forceVisibilityRefresh = false) {
    void withSceneAudience(io, campaignId, sceneId, async (_tx, { recipients, canSend, tacticalVisibilityEnabled, isActive }) => {
      for (const recipient of recipients) {
        if (!canSend(recipient)) continue;
        if (campaignId === spatialDemoCampaignId && (isActive || recipient.role !== 'PLAYER') && !tacticalVisibilityEnabled) {
          recipient.socket.emit('spatial:invalidated', { sceneId });
        }
        if (recipient.role !== 'PLAYER') recipient.socket.emit('geometry:changed', { campaignId, sceneId });
        else if (isActive && (tacticalVisibilityEnabled || forceVisibilityRefresh)) recipient.socket.emit('scene:visibility:invalidated',
          { sceneId, refreshSceneMetadata: forceVisibilityRefresh });
      }
    }).catch(() => request.log.error('Geometry change could not be published'));
  }

  async function mutate(request: FastifyRequest, reply: FastifyReply, sceneId: string, command: Parameters<typeof applyObstacleCommand>[2]) {
    reply.header('Cache-Control', 'no-store');
    const cookie = request.cookies[cookieName];
    if (!cookie) return reply.code(401).send({ error: 'UNAUTHENTICATED' });
    const requestId = operationRequestId(request.headers['idempotency-key']);
    if (requestId === 'invalid') return reply.code(400).send({ error: 'INVALID_REQUEST_ID' });
    const result = await applyObstacleCommand(digest(cookie), sceneId, command, requestId);
    if ('error' in result) return reply.code(statuses[result.error]).send({ error: result.error });
    if (!result.replayed) publish(result.campaignId, sceneId, request);
    if (!result.obstacle) return reply.code(204).send();
    const created = command.kind === 'create' || command.kind === 'cut_opening';
    return reply.code(created && !result.replayed ? 201 : 200).send({ obstacle: result.obstacle });
  }

  app.post('/api/scenes/:sceneId/environment',async(request,reply)=>{
    const cookie=request.cookies[cookieName];
    if(!cookie)return reply.code(401).send({error:'UNAUTHENTICATED'});
    const {sceneId}=parseBody(sceneParams,request.params);
    const command=parseBody(environmentCommand,request.body);
    try{
      const {campaignId,changes}=await interact(digest(cookie),sceneId,command);
      void publishEnvironment(io,campaignId,changes).catch(()=>request.log.warn('Environment refresh failed'));
      return reply.code(204).send();
    }catch(error){
      if(error instanceof RulesFault)return reply.code(error.status).send({error:error.code});
      throw error;
    }
  });
  app.put('/api/scenes/:sceneId/spatial', {bodyLimit:320*1024}, async (request, reply) => {
    reply.header('Cache-Control','private, no-store');
    const cookie=request.cookies[cookieName];
    if(!cookie)return reply.code(401).send({error:'UNAUTHENTICATED'});
    const {sceneId}=parseBody(sceneParams, request.params);
    const result=spatialDemoCampaignId && await readSpatial(digest(cookie),sceneId,parseBody(studioSchema,request.body));
    if(!result || !spatialDemoCampaignId)return reply.code(403).send({error:'FORBIDDEN'});
    if(result==='conflict')return reply.code(409).send({error:'CONFLICT'});
    publish(spatialDemoCampaignId,sceneId,request);
    return result;
  });
  app.get('/api/scenes/:sceneId/spatial', async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const cookie = request.cookies[cookieName];
    if (!cookie) return reply.code(401).send({ error: 'UNAUTHENTICATED' });
    const { sceneId } = parseBody(sceneParams, request.params);
    const result = spatialDemoCampaignId && await readSpatial(digest(cookie), sceneId);
    if (!result) return reply.code(404).send({ error: 'NOT_FOUND' });
    return result;
  });
  app.get(base, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const cookie = request.cookies[cookieName];
    if (!cookie) return reply.code(401).send({ error: 'UNAUTHENTICATED' });
    const { sceneId } = parseBody(sceneParams, request.params);
    const result = await readSceneGeometry(digest(cookie), sceneId, (request.query as { history?: unknown } | undefined)?.history === '1');
    if ('error' in result) return reply.code(statuses[result.error]).send({ error: result.error });
    return result;
  });
  app.post(base, (request, reply) => {
    const { sceneId } = parseBody(sceneParams, request.params);
    const { expectedRevision, ...fields } = parseBody(createObstacleCommandSchema, request.body);
    return mutate(request, reply, sceneId, { kind: 'create', fields, ...(expectedRevision !== undefined && { expectedRevision }) });
  });
  app.post(`${base}/history`, (request, reply) => {
    const { sceneId } = parseBody(sceneParams, request.params);
    return mutate(request, reply, sceneId, { kind: 'history', input: parseBody(geometryHistorySchema, request.body) });
  });
  app.post(`${obstaclePath}/move-group`, (request, reply) => {
    const { sceneId, obstacleId } = parseBody(obstacleParams, request.params);
    return mutate(request, reply, sceneId, { kind: 'move_group', id: obstacleId, input: parseBody(moveWallGroupSchema, request.body) });
  });
  app.post(`${obstaclePath}/opening`, (request, reply) => {
    const { sceneId, obstacleId } = parseBody(obstacleParams, request.params);
    return mutate(request, reply, sceneId, { kind: 'cut_opening', id: obstacleId, opening: parseBody(cutWallOpeningSchema, request.body) });
  });
  app.patch(`${base}/movement-policy`, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const cookie = request.cookies[cookieName];
    if (!cookie) return reply.code(401).send({ error: 'UNAUTHENTICATED' });
    const requestId = operationRequestId(request.headers['idempotency-key']);
    if (requestId === 'invalid') return reply.code(400).send({ error: 'INVALID_REQUEST_ID' });
    const { sceneId } = parseBody(sceneParams, request.params);
    const input = parseBody(updateMovementPolicySchema, request.body);
    const result = await setObstacleMovementPolicy(digest(cookie), sceneId, input, requestId);
    if ('error' in result) return reply.code(statuses[result.error]).send({ error: result.error });
    if (result.changed) publish(result.campaignId, sceneId, request);
    return result.settings;
  });
  app.patch(`${base}/visibility-policy`, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const cookie = request.cookies[cookieName];
    if (!cookie) return reply.code(401).send({ error: 'UNAUTHENTICATED' });
    const requestId = operationRequestId(request.headers['idempotency-key']);
    if (requestId === 'invalid') return reply.code(400).send({ error: 'INVALID_REQUEST_ID' });
    const { sceneId } = parseBody(sceneParams, request.params);
    const input = parseBody(updateVisibilityPolicySchema, request.body);
    const result = await setTacticalVisibilityPolicy(digest(cookie), sceneId, input, requestId);
    if ('error' in result) {
      if (result.error === 'BACKGROUND_MAP_NOT_PUBLIC') return reply.code(409).send({ error: result.error });
      return reply.code(statuses[result.error]).send({ error: result.error });
    }
    if (result.changed) publish(result.campaignId, sceneId, request, true);
    return result.settings;
  });
  app.patch(obstaclePath, (request, reply) => {
    const { sceneId, obstacleId } = parseBody(obstacleParams, request.params);
    const { expectedVersion, expectedRevision, ...fields } = parseBody(updateObstacleSchema, request.body);
    return mutate(request, reply, sceneId, { kind: 'update', id: obstacleId, expectedVersion,
      ...(expectedRevision !== undefined && { expectedRevision }), fields });
  });
  app.delete(obstaclePath, (request, reply) => {
    const { sceneId, obstacleId } = parseBody(obstacleParams, request.params);
    const { expectedVersion, expectedRevision } = parseBody(deleteObstacleSchema, request.body);
    return mutate(request, reply, sceneId, { kind: 'delete', id: obstacleId, expectedVersion,
      ...(expectedRevision !== undefined && { expectedRevision }) });
  });
  registerPlayerDoorRoutes(app, publish);
}
