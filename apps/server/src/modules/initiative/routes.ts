import { publishTokenState } from '../../realtime/tokenEvents.js';
import { publishEnvironment } from '../geometry/environment.js';
import { stealthView } from './stealth.js';
import { stealthCommandSchema,stealthViewSchema } from '@nri/contracts/rule-http';
import { combatEditSchema, economySchema } from '@nri/contracts/rule-http';
import { tokenEconomy } from './economy.js';
import { RulesFault } from '../rulesets/packages.js';
import { withCampaignAudience,withSceneAudience } from '../../realtime/campaignAudience.js';
import { idSchema } from '@nri/contracts';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Server } from 'socket.io';
import { cookieName } from '../../config/runtime.js';
import { db } from '../../db/index.js';
import { scenes,tokens } from '../../db/schema.js';
import { isPlayerScene } from '../../domain/sceneLevels.js';
import { publishInitiative } from '../../realtime/initiativeEvents.js';
import { digest, parseBody } from '../../security/access.js';
import { commandSessionIsActive, lockCampaignActor } from '../../security/commandAccess.js';
import { readPlayerSceneProjection } from '../visibility/projection.js';
import { endTurnSchema, changeInitiative, editInitiativeSchema, initiativeProjection, initiativeVersionSchema, readInitiative, startInitiativeSchema } from './service.js';

const errorStatus = { UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, CONFLICT: 409, SCENE_NOT_ACTIVE: 409, INVALID_TOKEN: 400 };

export function registerInitiativeRoutes(app: FastifyInstance, io: Server) {
  app.route({
    method:['GET','POST'],url:'/api/campaigns/:campaignId/stealth/:tokenId',
    async handler(request,reply){
      const cookie=request.cookies[cookieName];
      if(!cookie)return reply.code(401).send({error:'UNAUTHENTICATED'});
      const params=request.params as {campaignId:string;tokenId:string};
      const campaignId=parseBody(idSchema,params.campaignId), tokenId=parseBody(idSchema,params.tokenId);
      const cmd=request.method==='POST'?parseBody(stealthCommandSchema,request.body):undefined;
      reply.header('Cache-Control','private, no-store');
      const draw=(request.query as {draw?:string}).draw==='1';
      try{
        const result=await db.transaction(async tx=>{
          const hash=digest(cookie);
          const actor=await lockCampaignActor(tx,hash,campaignId,{strength:cmd?'update':'share'});
          if('error' in actor)throw new RulesFault(404,'NOT_FOUND');
          const state=await stealthView({tx,campaignId,userId:actor.userId,manager:actor.role!=='PLAYER'},tokenId,cmd,draw);
          if(!await commandSessionIsActive(tx,hash))throw new RulesFault(401,'UNAUTHENTICATED');
          const [subject]=cmd&&state?await tx.select().from(tokens).where(eq(tokens.id,tokenId)):[];
          return {state,subject};
        });
        if(cmd&&!result.state)return reply.code(404).send({error:'NOT_FOUND'});
        const subject=result.subject;
        if(subject)void withSceneAudience(io,campaignId,subject.sceneId,async (tx,scope)=>{
          const [scene]=await tx.select().from(scenes).where(eq(scenes.id,subject.sceneId));
          if(!scene)return;
          for(const who of scope.recipients){
            if(who.role==='PLAYER'){
              if(subject.hidden||(subject.ownerUserId&&subject.ownerUserId!==who.userId))continue;
              const projection=await readPlayerSceneProjection(tx,scene,who.userId);
              if(projection&&!projection.tokenIds.has(tokenId))continue;
            }
            if(!scope.canSend(who))continue;
            who.socket.emit('stealth:changed',{campaignId});
            if(subject.ownerUserId)who.socket.emit('combat:changed',{campaignId});
          }
        }).catch(()=>request.log.warn('Stealth refresh failed'));
        return stealthViewSchema.nullable().parse(result.state);
      }catch(error){
        if(error instanceof RulesFault)return reply.code(error.status).send({error:error.code});
        throw error;
      }
    },
  });
  app.route({
    method:['GET','POST'],url:'/api/campaigns/:campaignId/initiative/economy/:tokenId',
    async handler(request,reply) {
      const cookie=request.cookies[cookieName];
      if(!cookie)return reply.code(401).send({error:'UNAUTHENTICATED'});
      const params=request.params as {campaignId:string;tokenId:string};
      const campaignId=parseBody(idSchema,params.campaignId), tokenId=parseBody(idSchema,params.tokenId);
      const edit=request.method==='POST'?parseBody(combatEditSchema,request.body):undefined;
      const hash=digest(cookie);
      try {
        const result=await db.transaction(async tx=>{
          const actor=await lockCampaignActor(tx,hash,campaignId,{strength:edit?'no key update':'share'});
          if('error' in actor||!await commandSessionIsActive(tx,hash))throw new RulesFault(404,'NOT_FOUND');
          const manager=actor.role!=='PLAYER';
          const snapshot=await readInitiative(tx,campaignId);
          const sceneId=snapshot?.tracker?.sceneId;
          if(!sceneId||!snapshot?.available||!snapshot.tracker?.active)return null;
          if(!manager){
            if(!await isPlayerScene(tx,{id:sceneId,campaignId},actor.userId))return null;
            const [scene]=await tx.select().from(scenes).where(eq(scenes.id,sceneId));
            if(!scene)return null;
            const projection=await readPlayerSceneProjection(tx,scene,actor.userId);
            if(projection&&!projection.tokenIds.has(tokenId))return null;
          }
          const state=await tokenEconomy({tx,campaignId,userId:actor.userId,manager},tokenId,edit);
          if(!state)return null;
          const [token]=await tx.select({owner:tokens.ownerUserId,hidden:tokens.hidden}).from(tokens).where(eq(tokens.id,tokenId));
          return {state,owner:token?.hidden?null:token?.owner};
        });
        if(edit&&!result)return reply.code(404).send({error:'NOT_FOUND'});
        if(edit&&result)void withCampaignAudience(io,campaignId,async (_tx,scope)=>{
          for(const who of scope.recipients)if(scope.canSend(who)&&(who.role!=='PLAYER'||who.userId===result.owner))
            who.socket.emit('combat:changed',{campaignId});
        }).catch(()=>request.log.warn('Combat refresh failed'));
        return economySchema.nullable().parse(result?.state??null);
      } catch(error) {
        if(error instanceof RulesFault)return reply.code(error.status).send({error:error.code});
        throw error;
      }
    },
  });
  app.get('/api/campaigns/:campaignId/initiative', async (request, reply) => {
    const cookie = request.cookies[cookieName];
    if (!cookie) return reply.code(401).send({ error: 'UNAUTHENTICATED' });
    const campaignId = parseBody(idSchema, (request.params as { campaignId: string }).campaignId);
    const tokenHash = digest(cookie);
    const result = await db.transaction(async (tx) => {
      const actor = await lockCampaignActor(tx, tokenHash, campaignId);
      if ('error' in actor) return { error: actor.error } as const;
      const snapshot = await readInitiative(tx, campaignId);
      if (!await commandSessionIsActive(tx, tokenHash)) return { error: 'UNAUTHENTICATED' } as const;
      let visibleTokenIds: Set<string> | undefined;
      if (actor.role === 'PLAYER' && snapshot?.tracker?.sceneId) {
        if (!await isPlayerScene(tx, { id: snapshot.tracker.sceneId, campaignId }, actor.userId)) return { view: { tracker: null, entries: [] } } as const;
        const [scene] = await tx.select({ id: scenes.id, width: scenes.width, height: scenes.height, gridSize: scenes.gridSize })
          .from(scenes).where(eq(scenes.id, snapshot.tracker.sceneId)).for('share').limit(1);
        if (scene) {
          const visibility = await readPlayerSceneProjection(tx, scene, actor.userId);
          if (visibility) visibleTokenIds = visibility.tokenIds;
        }
      }
      return { view: initiativeProjection(snapshot!, actor.role !== 'PLAYER', visibleTokenIds) };
    });
    if ('error' in result) return result.error === 'UNAUTHENTICATED'
      ? reply.code(401).send({ error: result.error }) : reply.code(404).send({ error: 'NOT_FOUND' });
    return result.view;
  });

  for (const action of ['start', 'advance', 'stop', 'entries', 'end-turn'] as const) {
    app.post(`/api/campaigns/:campaignId/initiative/${action}`, async (request, reply) => {
      const cookie = request.cookies[cookieName];
      if (!cookie) return reply.code(401).send({ error: 'UNAUTHENTICATED' });
      const campaignId = parseBody(idSchema, (request.params as { campaignId: string }).campaignId).toLowerCase();
      const command = action === 'start' ? { action, input: parseBody(startInitiativeSchema, request.body) }
        : action === 'end-turn' ? { action, input: parseBody(endTurnSchema, request.body) }
        : action === 'entries' ? { action, input: parseBody(editInitiativeSchema, request.body) }
        : { action, input: parseBody(initiativeVersionSchema, request.body) };
      const result = await changeInitiative(digest(cookie), campaignId, command);
      if ('error' in result) return reply.code(errorStatus[result.error]).send({ error: result.error });
      if (result.revealed?.length) void publishTokenState(io, campaignId, result.sceneId,
        result.revealed.map(t => ({...t,publication:'create'})))
        .catch(() => request.log.error('Committed encounter could not be published'));
      if(result.fire)void publishEnvironment(io,campaignId,result.fire).catch(()=>request.log.warn('Fire refresh failed'));
      void publishInitiative(io, campaignId, result.version).catch(() => request.log.error('Committed initiative could not be published'));
      return result.view;
    });
  }
}
