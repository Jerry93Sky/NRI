import { playerSheetControl } from '../tokens/control.js';
import { randomUUID } from 'node:crypto';
import { and,eq,isNull,sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Server } from 'socket.io';
import { canSit,innSeats,stairFoot,stairHead,inInn,innDoor,innDefaults,innFixtures,durability,environmentNames,environmentSchema,extent,portable,structure,worldObjectSchema,
  type EnvironmentCommand,type EnvironmentKind,type WorldObject,type Environment } from '@nri/contracts/spatial';
import { blankItem } from '@nri/contracts/item-studio';
import { dndEditionForPackage } from '@nri/contracts/dnd';
import { auditEvents,characters,initiatives,sceneEnvironment,scenes,tokens,tokenStealth } from '../../db/schema.js';
import { db } from '../../db/index.js';
import { spatialDemoCampaignId } from '../../config/runtime.js';
import { commandSessionIsActive,lockCampaignSceneActor,type Transaction } from '../../security/commandAccess.js';
import { rollServerDie as die } from '../../domain/serverDice.js';
import { publishTokenState } from '../../realtime/tokenEvents.js';
import { publishCharacterChanged } from '../../realtime/characterEvents.js';
import { withSceneAudience } from '../../realtime/campaignAudience.js';
import { type CampaignContext } from '../characters/persistence.js';
import { characterHolder,insertItem,listHeld,recordItem,removeItem } from '../inventory/service.js';
import { checkInventory,reject } from '../inventory/graph.js';
import { tokenEconomy } from '../initiative/economy.js';
import { noticeMovement } from '../initiative/stealth.js';
import { readVisionBlockers } from '../visibility/projection.js';
import { createSceneSight } from '../visibility/sight.js';
import { readGeometrySettings } from './service.js';
import { demoScene,publicSegments } from './spatial.js';

const stored=worldObjectSchema.extend({definition:z.uuid().optional(),itemVersion:z.int().optional()});
const dataSchema=z.strictObject({upstairs:environmentSchema.shape.upstairs,seated:environmentSchema.shape.seated,loot:environmentSchema.shape.loot,inn:environmentSchema.shape.inn,flight:environmentSchema.shape.flight,objects:z.array(stored).max(96),log:environmentSchema.shape.log});
type Data=z.infer<typeof dataSchema>&{version:number};
type ObjectState=Data['objects'][number];
type Figure=typeof tokens.$inferSelect;
type Point={x:number;y:number};
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const effects=(sceneId:string)=>({sceneId,characters:new Set<string>(),tokens:[] as {id:string;version:number;publication:'update'}[]});
type Changes=ReturnType<typeof effects>;
const describe=(d:Data,msg:string)=>{d.log=[msg,...d.log].slice(0,8)};
async function load(tx:Transaction,sceneId:string):Promise<Data>{
  const [row]=await tx.select().from(sceneEnvironment).where(eq(sceneEnvironment.sceneId,sceneId));
  return row?{...dataSchema.parse(row.document),version:row.revision}:{objects:[],version:0,log:[]};
}
async function save(tx:Transaction,sceneId:string,d:Data){
  const document=dataSchema.parse({upstairs:d.upstairs,seated:d.seated,loot:d.loot,inn:d.inn,flight:d.flight,objects:d.objects,log:d.log}),revision=d.version+1;
  const [row]=await tx.insert(sceneEnvironment).values({sceneId,revision,document})
    .onConflictDoUpdate({target:sceneEnvironment.sceneId,set:{revision,document},setWhere:eq(sceneEnvironment.revision,d.version)})
    .returning({revision:sceneEnvironment.revision});
  if(!row)reject('ENV_STALE');
}
export async function environmentView(tx:Transaction,sceneId:string,campaignId:string,manager:boolean,userId:string):Promise<Environment>{
  const d=await load(tx,sceneId);
  const items=await tx.execute<{id:string;tokenId:string;kind:EnvironmentKind;version:number}>(sql`
    SELECT i.id,t.id as "tokenId",substr(def.sample_key,5) as kind,i.version FROM item_instances i
    JOIN item_definitions def ON i.definition_id=def.id
    JOIN characters c ON c.id=i.holder_id AND c.campaign_id=i.campaign_id
    JOIN tokens t ON t.character_id=c.id AND t.scene_id=${sceneId} AND t.deleted_at IS NULL
    WHERE i.campaign_id=${campaignId} AND i.holder_kind='CHARACTER' AND c.archived_at IS NULL
      AND (${manager} OR c.owner_user_id=${userId}) AND i.definition_revision=1
      AND def.sample_key in ('r73:book','r73:bottle','r73:stone') AND i.parent_id IS NULL AND i.equipped_slot IS NULL
      AND (${manager} OR (NOT t.hidden AND t.owner_user_id=${userId}))`);
  const visible=new Set<string>();
  if(d.upstairs?.length||Object.keys(d.seated??{}).length){
    const rows=await tx.select({id:tokens.id}).from(tokens).where(and(eq(tokens.sceneId,sceneId),
      isNull(tokens.deletedAt),manager?undefined:and(eq(tokens.hidden,false),sql`${tokens.opacity}>0`)));
    for(const row of rows)visible.add(row.id);
  }
  return environmentSchema.parse({
    upstairs:d.upstairs?.filter(id=>visible.has(id)),
    seated:d.seated&&Object.fromEntries(Object.entries(d.seated).filter(([id])=>visible.has(id))),
    loot:d.inn?.chest?(d.loot??['book','bottle']):undefined,
    inn:d.inn,flight:d.flight,version:d.version,log:d.log,held:items.rows,
    objects:d.objects.map(({definition:_,itemVersion:__,...o})=>o)});
}
async function definition(ctx:CampaignContext,kind:EnvironmentKind){
  const doc=blankItem(environmentNames[kind]);
  doc.art=kind==='bottle'?'cordial':'seal';
  const id=randomUUID(),key='r73:'+kind;
  const result=await ctx.tx.execute<{id:string}>(sql`INSERT INTO item_definitions(id,owner_id,document,sample_key)
    VALUES(${id},${ctx.userId},${JSON.stringify(doc)}::jsonb,${key})
    ON CONFLICT(owner_id,sample_key) DO UPDATE SET sample_key=excluded.sample_key RETURNING id`);
  const def=result.rows[0]!.id;
  await ctx.tx.execute(sql`INSERT INTO item_revisions(definition_id,revision,document)
    VALUES(${def},1,${JSON.stringify(doc)}::jsonb) ON CONFLICT DO NOTHING`);
  return def;
}
async function pickup(ctx:CampaignContext,cid:string,o:ObjectState){
  if(!o.definition||!portable(o.kind))reject('ENV_INVALID');
  const holder=characterHolder(cid);
  const item={id:o.id,definitionId:o.definition,definitionRevision:1,quantity:1,version:(o.itemVersion??0)+1,
    originId:o.id,parentId:null,equippedSlot:null,charges:null,durability:null,properties:{},spec:blankItem(environmentNames[o.kind])};
  checkInventory([...(await listHeld(ctx,holder)),item]);
  await insertItem(ctx,holder,item);
  if(item.version>1)await ctx.tx.execute(sql`UPDATE item_instances SET version=${item.version} WHERE id=${o.id}`);
  await recordItem(ctx,'pickup',item,1,null,holder);
}
async function figures(tx:Transaction,id:string){
  return tx.select().from(tokens).where(and(eq(tokens.sceneId,id),isNull(tokens.deletedAt))).for('update');
}
async function impact(tx:Transaction,campaignId:string,changes:Changes,t:Figure,damage:number,landing?:Point){

  if(t.characterId){
    const [sheet]=await tx.select().from(characters).where(and(eq(characters.id,t.characterId),
      eq(characters.campaignId,campaignId),isNull(characters.archivedAt))).for('update');
    if(sheet&&dndEditionForPackage(sheet)&&typeof sheet.values['hit-points']==='number'){
      const temp=Number(sheet.values['temporary-hit-points']??0);
      const values={...sheet.values,'hit-points':Math.max(0,sheet.values['hit-points']-Math.max(0,damage-temp))};
      if('temporary-hit-points' in sheet.values)Object.assign(values,{'temporary-hit-points':Math.max(0,temp-damage)});
      await tx.update(characters).set({values,revision:sheet.revision+1,updatedAt:new Date()}).where(eq(characters.id,sheet.id));
      changes.characters.add(sheet.id);
    }
  }
  const resources=structuredClone(t.resources);
  const bar=resources.find(r=>r.maximum>0&&/^(hp|оз|хиты)$/i.test(r.label));
  if(bar)bar.current=Math.max(0,bar.current-damage);
  if(landing||bar){
    const [next]=await tx.update(tokens).set({...landing,resources,version:sql`${tokens.version}+1`})
      .where(eq(tokens.id,t.id)).returning();
    if(next){
      const previous={...t};
      Object.assign(t,next);
      changes.tokens.push({id:t.id,version:next.version,publication:'update'});
      if(landing)await noticeMovement(tx,t.sceneId,[{previous,token:next}],[]);
    }
  }

}
const inside=(o:WorldObject,p:Point)=>{const e=extent(o);return Math.abs(p.x-o.x)<e.x&&Math.abs(p.y-o.y)<e.y};
export async function innOccupants(tx:Transaction,sceneId:string){
  const d=await load(tx,sceneId);
  return {upper:new Set(d.upstairs),seated:d.seated??{},gaps:d.objects.filter(o=>structure(o)&&!o.hp)};
}
export function crossesGap(gaps:WorldObject[],route:Point[]){
  return gaps.some(o=>route.slice(1).some((b,i)=>{
    const a=route[i]!,e=extent(o);
    let lo=0,hi=1;
    for(const axis of ['x','y'] as const){
      const delta=b[axis]-a[axis],offset=o[axis]-a[axis];
      if(!delta){if(Math.abs(offset)>=e[axis])return false;continue}
      const u=(offset-e[axis])/delta,v=(offset+e[axis])/delta;
      lo=Math.max(lo,Math.min(u,v));hi=Math.min(hi,Math.max(u,v));
    }
    return hi>lo;
  }));
}
async function collapse(tx:Transaction,campaignId:string,d:Data,o:ObjectState,changes:Changes,all:Figure[]){
  o.hp=0;o.burning=false;
  const lamp=o.kind==='chandelier';
  const damage=lamp?die(6)+die(6):die(6);
  for(const t of all){
    if(t.hidden||d.upstairs?.includes(t.id)||!(lamp?distance(t,o)<=1.5:inside(o,t)))continue;
    const axis=o.across?'y':'x',e=extent(o);
    // Prefer a free square at the nearest end. Never leave a survivor in a collapsed adjacent span.
    const side=t[axis]<o[axis]?-1:1;
    const candidates:Point[]=[];
    for(const direction of [side,-side])for(let n=1;n<=60;n++){
      const p={x:t.x,y:t.y};
      p[axis]=o[axis]+direction*(e[axis]+n);
      if(p[axis]<0||p[axis]>60)break;
      if(d.objects.some(a=>structure(a)&&inside(a,p)))continue;
      candidates.push(p);
      if(!all.some(a=>!a.hidden&&a!==t&&distance(p,a)<.9))break;
    }
    const landing=candidates.find(p=>!all.some(a=>!a.hidden&&a!==t&&distance(p,a)<.9))??candidates[0];
    if(!lamp&&!landing)reject('ENV_SPACE');
    await impact(tx,campaignId,changes,t,damage,lamp?undefined:landing);
  }
  describe(d,(lamp?'Люстра упала':'Обрушение · '+environmentNames[o.kind])+ ' · урон в зоне '+damage);
}
async function burn(tx:Transaction,campaignId:string,d:Data,changes:Changes,all:Figure[]){
  delete d.flight;
  const burning=d.objects.filter(o=>o.burning&&o.hp>0);
  for(const o of burning){
    for(const t of all)if(!t.hidden&&!d.upstairs?.includes(t.id)&&inside(o,t))await impact(tx,campaignId,changes,t,1);
    for(const other of d.objects){
      if(o===other||!structure(other)||!other.hp||other.burning||burning.includes(other))continue;
      const a=extent(o),b=extent(other);
      if(Math.abs(o.x-other.x)<=a.x+b.x+.25&&Math.abs(o.y-other.y)<=a.y+b.y+.25){
        other.burning=true;describe(d,'Огонь перекинулся · '+environmentNames[other.kind]);
      }
    }
    o.hp=Math.max(0,o.hp-2);
    if(!o.hp)await collapse(tx,campaignId,d,o,changes,all);
    else describe(d,environmentNames[o.kind]+' горит · прочность '+o.hp);
  }
}
export async function advanceFire(tx:Transaction,campaignId:string,sceneId:string){
  if(campaignId!==spatialDemoCampaignId)return;
  const d=await load(tx,sceneId);
  if(!d.objects.some(o=>o.burning))return;
  const changes=effects(sceneId);
  await burn(tx,campaignId,d,changes,await figures(tx,sceneId));
  await save(tx,sceneId,d);
  return changes;
}
export async function publishEnvironment(io:Server,campaignId:string,changes:Changes){
  const {sceneId}=changes;
  await Promise.all([
    withSceneAudience(io,campaignId,sceneId,async(_tx,scope)=>{
      for(const who of scope.recipients)if(scope.canSend(who)){
        who.socket.emit('spatial:invalidated',{sceneId});
        who.socket.emit('combat:changed',{campaignId});
      }
    }),
    ...(changes.tokens.length?[publishTokenState(io,campaignId,sceneId,changes.tokens)]:[]),
    ...[...changes.characters].map(id=>publishCharacterChanged(io,campaignId,id))
  ]);
}
export async function interact(tokenHash:string,sceneId:string,cmd:EnvironmentCommand){
  return db.transaction(async tx=>{
    const actor=await lockCampaignSceneActor(tx,tokenHash,sceneId,{campaignStrength:'no key update',sceneStrength:'update'});
    if('error' in actor)reject('FORBIDDEN',403);
    const {scene,role,userId}=actor,manager=role!=='PLAYER',campaignId=scene.campaignId;
    if(!demoScene(scene)||scene.gridSize!==32||scene.width!==1920||scene.height!==1920||
      (await readGeometrySettings(tx,sceneId)).tacticalVisibilityEnabled)reject('FORBIDDEN',403);
    const plan=await publicSegments(tx,scene);
    if(!plan)reject('FORBIDDEN',403);
    const ctx:CampaignContext={tx,userId,manager,campaignId,tokenHash,members:actor.roles};
    const d=await load(tx,sceneId),changes=effects(sceneId);
    let arrival:Figure|undefined;
    delete d.flight;
    // Pose and floor commands advance the token version and recheck availability
    // under the scene lock. Unrelated guests may stand or climb concurrently.
    if(cmd.version!==d.version&&!['sit','stand','ascend','descend'].includes(cmd.op))reject('ENV_STALE');
    const all=await figures(tx,sceneId);
    const [battle]=await tx.select().from(initiatives).where(and(eq(initiatives.campaignId,campaignId),
      eq(initiatives.sceneId,sceneId),eq(initiatives.active,true)));
    const o='id' in cmd?d.objects.find(a=>a.id===cmd.id):undefined;
    const op=cmd.op;
    if(!('tokenId' in cmd)){
      if(!manager)reject('FORBIDDEN',403);
      if(cmd.op==='place'){
        const ford=cmd.kind==='bridge'&&plan.length>0;
        const obj:ObjectState={id:randomUUID(),kind:cmd.kind,across:!ford&&cmd.across,
          ...(ford?{x:36,y:35}:cmd.point),hp:durability(cmd.kind),burning:false};
        const e=extent(obj);
        if(d.objects.length>=96||obj.x<e.x+1||obj.y<e.y+1||obj.x>59-e.x||obj.y>59-e.y||
          d.objects.some(other=>{
            const b=extent(other);
            return structure(obj)&&structure(other)?Math.abs(obj.x-other.x)<e.x+b.x&&Math.abs(obj.y-other.y)<e.y+b.y:
              !other.hp&&structure(other)&&inside(other,obj);
          }))reject('ENV_SPACE');
        if(portable(obj.kind))obj.definition=await definition(ctx,obj.kind);
        d.objects.push(obj);describe(d,'Размещено · '+environmentNames[obj.kind]);
      }else if(op==='tick'){
        if(battle||!d.objects.some(a=>a.burning))reject('ENV_INVALID');
        await burn(tx,campaignId,d,changes,all);
      }else{
        if(!o)reject('ENV_STALE');
        if(op==='restore'){o.hp=durability(o.kind);o.burning=false}
        else d.objects=d.objects.filter(a=>a!==o);
        describe(d,(op==='restore'?'Восстановлено':'Убрано')+' · '+environmentNames[o.kind]);
      }
    }else{
      const t=all.find(f=>f.id===cmd.tokenId&&!f.hidden&&(manager||f.ownerUserId===userId));
      if(!t||t.version!==cmd.tokenVersion)reject('ENV_STALE');
      if(t.characterId){
        const [sheet]=await tx.select().from(characters).where(and(eq(characters.id,t.characterId),
          eq(characters.campaignId,campaignId),isNull(characters.archivedAt)));
        if(sheet&&dndEditionForPackage(sheet)&&sheet.values['hit-points']===0)reject('ENV_DOWN');
      }
      if(!manager&&!await playerSheetControl(tx,campaignId,t.characterId,userId))reject('FORBIDDEN',403);
      const upstairs=d.upstairs?.includes(t.id)??false;
      const seated=d.seated?.[t.id]!==undefined;
      const travel=cmd.op==='ascend'||cmd.op==='descend';
      if((upstairs&&cmd.op!=='descend')||(seated&&cmd.op!=='stand'))reject('ENV_INVALID');
      if(travel||cmd.op==='sit'||cmd.op==='stand'||cmd.op==='loot'){
        if(!plan.some(innDoor)||!inInn(t)||t.locked)reject('ENV_BLOCKED');
        if(battle&&cmd.op!=='stand'&&cmd.op!=='loot')reject('ENV_TURN');
      }
      const budget=await tokenEconomy(ctx,t.id);
      if(battle&&!budget&&cmd.op!=='stand')reject('ENV_TURN');
      if(budget&&cmd.op!=='stand')await tokenEconomy(ctx,t.id,{operation:op==='loot'||op==='inn'||op==='take'||op==='drop'?'object':'action',entryId:budget.entryId,turn:budget.turn,version:budget.version});
      if(cmd.op==='ascend'||cmd.op==='descend'||cmd.op==='sit'||cmd.op==='stand'){
        let landing:Point|undefined;
        if(cmd.op==='sit'){
          const seat=innSeats[cmd.seat];
          if(!seat||!canSit(t,seat)||!t.characterId)reject('ENV_RANGE');
          const occupied=all.some(v=>d.seated?.[v.id]===cmd.seat);
          if(occupied)reject('ENV_SPACE');
          (d.seated??={})[t.id]=cmd.seat;
        }else if(cmd.op==='stand'){
          if(!seated)reject('ENV_INVALID');
          delete d.seated![t.id];
        }else{
          if(upstairs!==(cmd.op==='descend'))reject('ENV_INVALID');
          const from=upstairs?stairHead:stairFoot;
          if(distance(t,from)>1.55||(upstairs?t.y>24.85:t.y<28.35))reject('ENV_RANGE');
          const exit=upstairs?stairFoot:stairHead;
          landing=[0,1,2].map(dx=>({x:exit.x+dx,y:exit.y})).find(pos=>
            !all.some(v=>v.id!==t.id&&Boolean(d.upstairs?.includes(v.id))!==upstairs&&distance(v,pos)<.68));
          if(!landing)reject('ENV_SPACE');
          d.upstairs=upstairs?d.upstairs!.filter(id=>id!==t.id):[...(d.upstairs??[]),t.id];
        }
        const [next]=await tx.update(tokens).set({...landing,version:t.version+1}).where(eq(tokens.id,t.id)).returning();
        changes.tokens.push({id:t.id,version:next!.version,publication:'update'});
        if(landing)arrival=next;
      }else{
      if(cmd.op==='inn'&&(!plan.some(innDoor)||!inInn(t)))reject('ENV_BLOCKED');
      const point=cmd.op==='loot'?innFixtures.chest:cmd.op==='inn'?innFixtures[cmd.fixture]:'point' in cmd?cmd.point:o;
      if(!point)reject('ENV_STALE');
      const range=op==='shoot'?12:op==='throw'?6:op==='drop'?1.5:1.75;
      const e=o?extent(o):{x:0,y:0};
      const near={x:Math.max(point.x-e.x,Math.min(point.x+e.x,t.x)),y:Math.max(point.y-e.y,Math.min(point.y+e.y,t.y))};
      if(distance(near,t)>range)reject('ENV_RANGE');
      const px=(p:Point)=>({x:p.x*32,y:p.y*32});
      if(!createSceneSight(scene,[{origin:px(t),radius:1920}],await readVisionBlockers(tx,sceneId)).canSeePoint(px(near)))reject('ENV_BLOCKED');
      if(cmd.op==='inn'){
        const inn=d.inn??={...innDefaults};
        const key=cmd.fixture;
        inn[key]=!inn[key];
        describe(d,key==='chest'?(inn.chest?'Сундук открыт':'Сундук закрыт'):
          key==='hearth'?(inn.hearth?'Очаг разожжён':'Очаг погашен'):(inn.candles?'Свечи зажжены':'Свечи погашены'));
      }else if(cmd.op==='loot'||op==='take'||'point' in cmd){
        if(!t.characterId)reject('ENV_SHEET');
        const cid=t.characterId;
        const [sheet]=await tx.select().from(characters).where(and(eq(characters.id,cid),eq(characters.campaignId,campaignId),
          isNull(characters.archivedAt))).for('update');
        if(!sheet||(!manager&&sheet.ownerUserId!==userId))reject('FORBIDDEN',403);
        if(cmd.op==='loot'){
          if(!d.inn?.chest)reject('ENV_INVALID');
          const stock=d.loot??=['book','bottle'];
          const index=stock.indexOf(cmd.kind);
          if(index<0)reject('ENV_STALE');
          const def=await definition(ctx,cmd.kind);
          await pickup(ctx,cid,{...innFixtures.chest,id:randomUUID(),definition:def,kind:cmd.kind,hp:1,burning:false,across:false});
          stock.splice(index,1);
          describe(d,'Из сундука · '+environmentNames[cmd.kind]);
        }else if('point' in cmd){
          const inventory=await environmentView(tx,sceneId,campaignId,manager,userId);
          const held=inventory.held.find(a=>a.id===cmd.id&&a.tokenId===t.id&&a.version===cmd.itemVersion);
          const holder=characterHolder(cid),item=(await listHeld(ctx,holder)).find(a=>a.id===cmd.id);
          if(!held||!item||item.quantity!==1||item.originId!==item.id||item.version!==cmd.itemVersion)reject('ENV_STALE');
          if(d.objects.length>=96||d.objects.some(g=>!g.hp&&structure(g)&&inside(g,point)))reject('ENV_SPACE');
          await removeItem(ctx,item.id);
          await recordItem(ctx,op,item,1,holder,null);
          const smash=held.kind==='bottle'&&op==='throw';
          let damage=op==='throw'?(held.kind==='book'?1:die(4)):0;
          if(damage){
            d.flight={id:item.id,kind:held.kind,from:{x:t.x,y:t.y},to:cmd.point};
            const target=all.find(a=>!a.hidden&&a.id!==t.id&&!d.upstairs?.includes(a.id)&&distance(point,a)<=.75);
            if(target)await impact(tx,campaignId,changes,target,damage);else damage=0;
          }
          if(!smash)d.objects.push({...cmd.point,id:item.id,kind:held.kind,across:false,hp:1,burning:false,
            definition:item.definitionId,itemVersion:item.version});
          describe(d,(smash?'Бутылка разбилась':environmentNames[held.kind])+(damage?' · бросок, урон '+damage:smash?'':' · на земле'));
        }else{
          if(!o)reject('ENV_STALE');
          await pickup(ctx,cid,o);d.objects=d.objects.filter(a=>a!==o);describe(d,'Подобрано · '+environmentNames[o.kind]);
        }
        changes.characters.add(cid);
      }else{
        if(!o||!o.hp)reject('ENV_INVALID');
        if(o.kind==='chandelier'&&op==='shoot'){
          const roll=die(20);
          if(roll+5>=12)await collapse(tx,campaignId,d,o,changes,all);
          describe(d,'Подвес · к20 '+roll+' + 5 против 12 · '+(o.hp?'промах':'попадание'));
        }else if(structure(o)){
          if(op==='ignite'&&!o.burning){o.burning=true;describe(d,'Подожжено · '+environmentNames[o.kind])}
          else if(op==='douse'&&o.burning){o.burning=false;describe(d,'Потушено · '+environmentNames[o.kind])}
          else if(op==='break'||(op==='cut'&&o.kind==='bridge')){
            o.hp=Math.max(0,o.hp-(op==='cut'?6:die(4)+2));
            if(!o.hp)await collapse(tx,campaignId,d,o,changes,all);
            else describe(d,environmentNames[o.kind]+' · осталось '+o.hp);
          }else reject('ENV_INVALID');
        }else reject('ENV_INVALID');
      }
      }
      if(['shoot','throw','break','cut','ignite'].includes(op))
        await tx.execute(sql`UPDATE token_stealth SET data=data-'roll'-'total'-'spotted'-'ready',version=version+1 WHERE token_id=${t.id} AND data ? 'total'`);
    }
    await save(tx,sceneId,d);
    // Observe the landing on the new floor, never a 2D path through the ceiling.
    if(arrival)await noticeMovement(tx,sceneId,[{previous:arrival,token:arrival}],[]);
    await tx.insert(auditEvents).values({campaignId,actorId:userId,action:'environment.'+op,targetId:'id' in cmd?cmd.id:sceneId});
    if(!await commandSessionIsActive(tx,tokenHash))reject('FORBIDDEN',403);
    return {campaignId,changes};
  });
}
