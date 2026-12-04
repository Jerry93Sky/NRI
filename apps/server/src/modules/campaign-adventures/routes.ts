import { and,eq } from 'drizzle-orm';
import type { FastifyInstance,FastifyRequest } from 'fastify';
import type { Server } from 'socket.io';
import { z } from 'zod';
import { adventureDeploySchema,directorCommandSchema,type AdventureAudience } from '@nri/contracts/campaign-adventures';
import { cookieName } from '../../config/runtime.js';
import { db } from '../../db/index.js';
import { memberships,users } from '../../db/schema.js';
import { lockCampaignActor } from '../../security/commandAccess.js';
import { digest,parseBody } from '../../security/access.js';
import { withCampaignAudience } from '../../realtime/campaignAudience.js';
import { publishInitiative } from '../../realtime/initiativeEvents.js';
import { publishSceneActivation } from '../../realtime/sceneEvents.js';
import { publishTokenState } from '../../realtime/tokenEvents.js';
import { deployAdventure } from './deploy.js';
import { runDirectorCommand,mayRefresh } from './director.js';
import { fault,instances,projectAdventure } from './model.js';

const path=z.object({campaignId:z.uuid()});
const campaignRoute='/api/campaigns/:campaignId/adventure';
function sessionHash(request:FastifyRequest) {
  const cookie=request.cookies[cookieName];
  if(!cookie)fault('UNAUTHENTICATED',401);
  return digest(cookie);
}
async function notify(io:Server,campaignId:string,affected:AdventureAudience[]) {
  await withCampaignAudience(io,campaignId,async (_tx,scope)=>{
    for(const r of scope.recipients) {
      if(scope.canSend(r)&&(r.role!=='PLAYER'||mayRefresh(affected,r.userId)))r.socket.emit('adventure:changed',{campaignId});
    }
  });
}
export function registerCampaignAdventureRoutes(app:FastifyInstance,io:Server) {
  app.post('/api/adventures/:id/releases/:revision/deploy',{config:{rateLimit:{max:12,timeWindow:'1 minute'}}},async (request,reply)=>{
    const hash=sessionHash(request);
    const {id,revision}=parseBody(z.object({id:z.uuid(),revision:z.coerce.number().int().positive().max(2147483646)}),request.params);
    const result=await deployAdventure(hash,id,revision,parseBody(adventureDeploySchema,request.body),()=>request.log.error('Adventure media cleanup requires review'));
    if(!result.replayed)void Promise.all([notify(io,result.campaignId,[{scope:'PARTY'}]),publishSceneActivation(io,result.campaignId)])
      .catch(()=>request.log.warn('Adventure deployment delivery interrupted'));
    return reply.code(result.replayed?200:201).send(result);
  });
  app.get(campaignRoute,async (request,reply)=>{
    reply.header('Cache-Control','private, no-store');
    const hash=sessionHash(request);
    const {campaignId}=parseBody(path,request.params);
    const adventure=await db.transaction(async tx=>{
      const actor=await lockCampaignActor(tx,hash,campaignId);
      if('error' in actor)fault(actor.error,actor.error==='UNAUTHENTICATED'?401:403);
      const [row]=await tx.select().from(instances).where(eq(instances.campaignId,campaignId));
      if(!row)return null;
      const manager=actor.role!=='PLAYER';
      const members=manager?await tx.select({id:memberships.userId,name:users.displayName}).from(memberships)
        .innerJoin(users,eq(memberships.userId,users.id)).where(and(eq(memberships.campaignId,campaignId),eq(memberships.role,'PLAYER'))):[];
      return projectAdventure(row,manager,actor.userId,members);
    });
    return {adventure};
  });
  app.post(campaignRoute+'/commands',{bodyLimit:160*1024},async (request)=>{
    const hash=sessionHash(request);
    const {campaignId}=parseBody(path,request.params);
    const result=await runDirectorCommand(hash,campaignId,parseBody(directorCommandSchema,request.body));
    if(!result.replayed && result.affected) {
      const deliveries=[notify(io,campaignId,result.affected)];
      if(result.activeScene)deliveries.push(publishSceneActivation(io,campaignId));
      if(result.initiativeVersion!==undefined)deliveries.push(publishInitiative(io,campaignId,result.initiativeVersion));
      if(result.tokenChanges?.records.length)deliveries.push(publishTokenState(io,campaignId,result.tokenChanges.sceneId,result.tokenChanges.records));
      void Promise.all(deliveries).catch(()=>request.log.warn('Adventure notification delivery interrupted'));
    }
    return {version:result.version,replayed:result.replayed};
  });
}
