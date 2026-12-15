import { crossesGap,innOccupants } from '../geometry/environment.js';
import type { FastifyInstance } from 'fastify';
import type { Server } from 'socket.io';
import { villageLook } from './villageLooks.js';
import { and, asc, eq, gt, isNull } from 'drizzle-orm';
import { furnitureFootprints, innDoor, heroCommandSchema, heroListSchema } from '@nri/contracts/spatial';
import { characterLooks, characters, scenes, tokens } from '../../db/schema.js';
import { spatialDemoCampaignId } from '../../config/runtime.js';
import { isPlayerScene } from '../../domain/sceneLevels.js';
import { withSceneAudience } from '../../realtime/campaignAudience.js';
import { publishCharacterChanged } from '../../realtime/characterEvents.js';
import { publishTokenState } from '../../realtime/tokenEvents.js';
import { demoScene, publicSegments, readStudio } from '../geometry/spatial.js';
import { readGeometrySettings } from '../geometry/service.js';
import { campaignScope, fail, mutate, type CampaignContext } from './persistence.js';
import { actor, command, param, parse } from './request.js';
import { manualSheet } from './builtInPackages.js';

async function activeMap(ctx: CampaignContext, owner: string, write=true) {
  if (ctx.campaignId !== spatialDemoCampaignId) return;
  const [map] = await ctx.tx.select().from(scenes).where(and(eq(scenes.campaignId, ctx.campaignId),
    eq(scenes.isActive,true), isNull(scenes.archivedAt))).for(write?'update':'share');
  if (!map || !demoScene(map) || map.gridSize !== 32 || map.width !== 1920 || map.height !== 1920 ||
      !await isPlayerScene(ctx.tx,map,owner) || (await readGeometrySettings(ctx.tx,map.id)).tacticalVisibilityEnabled ||
      !await publicSegments(ctx.tx,map)) return;
  return map;
}

async function roster(ctx: CampaignContext,sceneId:string) {
  const rows = await ctx.tx.select({id:characters.id,name:characters.name,package:characters.packageId,
    revision:characterLooks.revision,look:characterLooks.appearance}).from(characters)
    .leftJoin(characterLooks,eq(characterLooks.characterId,characters.id))
    .where(and(eq(characters.campaignId,ctx.campaignId),eq(characters.kind,'PC'),
      eq(characters.ownerUserId,ctx.userId),isNull(characters.archivedAt))).orderBy(asc(characters.id));
  // Match the visible, owned scene placement. Never infer a hidden token
  // from a difference in an otherwise accessible character's defaults.
  const defaults=new Map<string,ReturnType<typeof villageLook>>();
  if(rows.some(row=>!row.look)){
    const visible=await ctx.tx.select({id:tokens.characterId,marker:tokens.marker}).from(tokens)
      .where(and(eq(tokens.sceneId,sceneId),eq(tokens.ownerUserId,ctx.userId),
        eq(tokens.hidden,false),gt(tokens.opacity,0),isNull(tokens.deletedAt))).orderBy(asc(tokens.id));
    for(const t of visible)if(t.id&&!defaults.has(t.id))defaults.set(t.id,villageLook(t.marker));
  }
  return heroListSchema.parse({viewer:ctx.userId, heroes: rows.map(row=>({...row,look:row.look??defaults.get(row.id)??null,revision:row.revision??0,
    manual:row.package===manualSheet.pin.packageId}))});
}

type Hero = Pick<typeof characters.$inferSelect,'id'|'name'|'ownerUserId'|'packageId'>;
async function place(ctx: CampaignContext, map: typeof scenes.$inferSelect, hero: Hero) {
  const [existing] = await ctx.tx.select().from(tokens).where(and(eq(tokens.sceneId,map.id),
    eq(tokens.characterId,hero.id),isNull(tokens.deletedAt))).limit(1);
  // Never unhide a GM placement or change its controller as a side effect of dressing a hero.
  if (existing) return null;
  const occupied = await ctx.tx.select({x:tokens.x,y:tokens.y}).from(tokens)
    .where(and(eq(tokens.sceneId,map.id),isNull(tokens.deletedAt)));
  const layout = await readStudio(ctx.tx,map.id);
  // Start on the village road, or in the middle of a newly built 60-cell map.
  const village = map.title.endsWith(' · Деревня') || (await publicSegments(ctx.tx,map))?.some(innDoor);
  const furniture = furnitureFootprints(layout.props,!!village);
  const {gaps}=await innOccupants(ctx.tx,map.id);
  const cx = village ? 23 : 30, cy = village ? 32 : 30;
  for (let radius=0; radius<=6; radius++) for(let dx=-radius;dx<=radius;dx++) for(let dy=-radius;dy<=radius;dy++){
    if(Math.max(Math.abs(dx),Math.abs(dy))!==radius) continue;
    const x=cx+dx,y=cy+dy;
    if(village && y<31) continue;
    if(furniture.some(f=>f.contains(x,y)) || occupied.some(t=>Math.hypot(t.x-x,t.y-y)<1) ||
      layout.props.some(p=>Math.hypot(p.x/32-x,p.y/32-y)<1.5)) continue;
    if(crossesGap(gaps,[{x,y},{x,y}])) continue;
    const [token] = await ctx.tx.insert(tokens).values({sceneId:map.id,characterId:hero.id,
      ownerUserId:hero.ownerUserId,manualCharacter:hero.packageId===manualSheet.pin.packageId,
      name:Array.from(hero.name).slice(0,48).join(''),x,y,hidden:false,color:'#438781'}).returning();
    return token!;
  }
  fail(409,'INVALID_TRANSITION');
}

export async function placeApprovedHero(ctx:CampaignContext, id:string) {
  if(ctx.campaignId!==spatialDemoCampaignId) return null;
  const [hero]=await ctx.tx.select().from(characters).where(and(eq(characters.id,id),
    eq(characters.campaignId,ctx.campaignId),eq(characters.kind,'PC'),isNull(characters.archivedAt)));
  if(!hero?.ownerUserId) return null;
  const map=await activeMap(ctx,hero.ownerUserId);
  return map ? place(ctx,map,hero) : null;
}

export function registerHeroFigures(app: FastifyInstance,io:Server) {
  const path='/api/campaigns/:campaignId/scenes/:sceneId/heroes';
  app.get(path,request=>campaignScope(actor(request),param(request,'campaignId'),false,async ctx=>{
    if((await activeMap(ctx,ctx.userId,false))?.id!==param(request,'sceneId')) fail(404,'NOT_FOUND');
    return roster(ctx,param(request,'sceneId'));
  }));
  app.post(path,{bodyLimit:4096},async(request,reply)=>{
    const campaignId=param(request,'campaignId'),sceneId=param(request,'sceneId');
    const input=parse(heroCommandSchema,request.body);
    const key=command(request);
    let created:typeof tokens.$inferSelect|null=null;
    const result=await campaignScope(actor(request),campaignId,true,async ctx=>{
      const map=await activeMap(ctx,ctx.userId);
      if(!map || map.id!==sceneId) fail(404,'NOT_FOUND');
      const list=await roster(ctx,sceneId);
      return mutate(ctx,key,'hero.figure',{sceneId,...input},201,async()=>{
        let hero:Hero;
        if(input.action==='create'){
          if(list.heroes.some(h=>h.name.toLowerCase()===input.name.toLowerCase()) ||
             list.heroes.filter(h=>h.manual).length>=8) fail(409,'INVALID_TRANSITION');
          // Freeform notes never grant rule actions or bypass admission of a managed sheet.
          const [row]=await ctx.tx.insert(characters).values({...manualSheet.pin,campaignId,kind:'PC',
            name:input.name,ownerUserId:ctx.userId,formId:manualSheet.formId,values:{notes:input.notes}}).returning();
          hero=row!;
        }else{
          const row=list.heroes.find(h=>h.id===input.characterId);
          if(!row) fail(404,'NOT_FOUND');
          if(row.revision!==input.revision) fail(409,'REVISION_CONFLICT');
          hero={...row,ownerUserId:ctx.userId,packageId:row.manual?manualSheet.pin.packageId:''};
        }
        const data={revision:input.action==='create'?1:input.revision+1,appearance:input.look};
        await ctx.tx.insert(characterLooks).values({characterId:hero.id,...data})
          .onConflictDoUpdate({target:characterLooks.characterId,set:data});
        created=await place(ctx,map,hero);
        return {id:hero.id,data:{id:hero.id,revision:data.revision}};
      },async id=>{
        const row=list.heroes.find(h=>h.id===id);
        if(!row) fail(409,'RESULT_UNAVAILABLE');
        if(row.revision!==(input.action==='create'?1:input.revision+1)) fail(409,'REVISION_CONFLICT');
        return {id,revision:row.revision};
      });
    });
    const placement=created as typeof tokens.$inferSelect|null;
    if(result.id){
      const tasks=[publishCharacterChanged(io,campaignId,result.id),withSceneAudience(io,campaignId,sceneId,async(_tx,scope)=>{
        if(scope.isActive&&!scope.tacticalVisibilityEnabled)
          for(const who of scope.recipients) if(scope.canSend(who)) who.socket.emit('spatial:invalidated',{sceneId});
      })];
      if(placement) tasks.push(publishTokenState(io,campaignId,sceneId,[{...placement,publication:'create'}]));
      void Promise.all(tasks).catch(()=>request.log.warn('Committed hero refresh failed'));
    }
    return reply.code(result.status).send(result.data);
  });
}
