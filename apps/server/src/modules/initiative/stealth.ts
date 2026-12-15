import { floorMatch } from '../geometry/floor.js';
import { playerSheetControl } from '../tokens/control.js';
import { and,eq,isNull,sql } from 'drizzle-orm';
import { dndEditionForPackage } from '@nri/contracts/dnd';
import { evaluateRuleFields,executeRuleAction } from '@nri/contracts/rules';
import { type RuleCommand,type StealthCommand,type StealthView } from '@nri/contracts/rule-http';
import { auditEvents,campaignRulesLocks,characters,scenes,tokens,tokenStealth } from '../../db/schema.js';
import { rollServerDie } from '../../domain/serverDice.js';
import { isPlayerScene } from '../../domain/sceneLevels.js';
import type { Transaction } from '../../security/commandAccess.js';
import { readPlayerSceneProjection,readVisionBlockers } from '../visibility/projection.js';
import { createSceneSight } from '../visibility/sight.js';
import { effectiveRuleValues } from '../inventory/effective.js';
import { RulesFault,publishedPackage,ruleForm } from '../rulesets/packages.js';
import { tokenEconomy } from './economy.js';

type Token=typeof tokens.$inferSelect;
type State=typeof tokenStealth.$inferSelect;
type Data=State['data'];
type Scene=typeof scenes.$inferSelect;
type Point={x:number;y:number};
type Context={tx:Transaction;campaignId:string;userId:string;manager:boolean};
type Unit={t:Token;d:Data;version:number};
type Zone=StealthView['observers'][number]['zone'];
const empty=(t:Token):Data=>({owner:t.ownerUserId,character:t.characterId});
const watching=(u:Unit)=>!u.t.hidden&&!u.t.ownerUserId&&(u.d.watch??Boolean(u.t.characterId));
const bearing=(u:Unit)=>((u.d.bearing??u.t.rotation)%360+360)%360;
const rad=Math.PI/180;
const range=8;
function unit(t:Token,row?:State|null):Unit {
  return {t,version:row?.version??0,d:row&&row.sceneId===t.sceneId&&row.data.owner===t.ownerUserId&&row.data.character===t.characterId?row.data:empty(t)};
}
async function write(tx:Transaction,u:Unit){
  const [next]=await tx.insert(tokenStealth).values({tokenId:u.t.id,sceneId:u.t.sceneId,data:u.d})
    .onConflictDoUpdate({target:tokenStealth.tokenId,set:{sceneId:u.t.sceneId,data:u.d,version:sql`${tokenStealth.version}+1`},
      setWhere:eq(tokenStealth.version,u.version)}).returning({version:tokenStealth.version});
  if(!next)throw new RulesFault(409,'STEALTH_STALE');
  u.version=next.version;
}
async function units(tx:Transaction,id:string){
  const rows=await tx.select({t:tokens,state:tokenStealth}).from(tokens).leftJoin(tokenStealth,eq(tokens.id,tokenStealth.tokenId))
    .where(and(eq(tokens.sceneId,id),isNull(tokens.deletedAt)));
  return rows.map(({t,state})=>unit(t,state));
}
async function stats(tx:Transaction,actor:Token,campaignId:string,hide=false){
  if(actor.characterId){
    const [sheet]=await tx.select().from(characters).where(and(eq(characters.campaignId,campaignId),eq(characters.id,actor.characterId),isNull(characters.archivedAt)));
    if(sheet&&dndEditionForPackage(sheet)){
      const def=await publishedPackage(tx,sheet);
      const values=await effectiveRuleValues(tx,sheet,ruleForm(def,sheet.formId));
      if(hide){
        const result=executeRuleAction(def,{formId:sheet.formId,actionId:'stealth-check',values,states:[]},rollServerDie);
        if(result.ok)return {roll:result.value.rolls[0]?.value??0,total:result.value.score};
        throw new RulesFault(422,'STEALTH_UNAVAILABLE');
      }
      const fields=evaluateRuleFields(def,sheet.formId,values);
      if(fields.ok&&typeof fields.value['passive-perception']==='number')return {roll:0,total:fields.value['passive-perception']};
    }
  }
  const roll=hide?rollServerDie(20):10;
  return {roll,total:roll};
}
function vision(scene:Scene,blocks:Awaited<ReturnType<typeof readVisionBlockers>>,u:Unit,location:Point=u.t){
  const g=scene.gridSize,origin={x:location.x*g,y:location.y*g};
  const sight=createSceneSight(scene,[{origin,radius:g*range+1e-6}],blocks);
  const angle=bearing(u)*rad;
  const zone=(p:Point):Zone=>{
    const dx=p.x-location.x,dy=p.y-location.y,dist=Math.hypot(dx,dy);
    if(dist>range)return 'clear';
    if(!sight.canSeePoint({x:p.x*g,y:p.y*g}))return 'cover';
    const dot=dx*Math.cos(angle)+dy*Math.sin(angle);
    if(dist<.65||dot>=dist*Math.cos(25*rad))return 'center';
    return dot>=dist*Math.cos(55*rad)?'edge':'clear';
  };
  // Only return a clipped fan, never blocker geometry, hidden actors or perception scores.
  const fan=(half:number,visible?:(p:Point)=>boolean)=>{
    const points=[origin.x,origin.y];
    for(let i=-half;i<=half;i+=2){
      const theta=angle+i*rad,dx=Math.cos(theta)*g,dy=Math.sin(theta)*g;
      let end=origin;
      for(let step=1;step<=range*4;step++){
        const point={x:origin.x+dx*step/4,y:origin.y+dy*step/4};
        if(!sight.canSeePoint(point)||(visible&&!visible(point)))break;
        end=point;
      }
      points.push(Math.round(end.x),Math.round(end.y));
    }
    return points;
  };
  return {zone,fan};
}
function reveal(u:Unit){
  delete u.d.roll;delete u.d.total;delete u.d.ready;delete u.d.spotted;
}
async function detects(tx:Transaction,scene:Scene,actor:Unit,observer:Unit,zone:Zone){
  if(actor.d.total===undefined||actor.d.spotted?.includes(observer.t.id))return true;
  return zone==='center'||(zone==='edge'&&actor.d.total<=(await stats(tx,observer.t,scene.campaignId)).total);
}
function spot(actor:Unit,id:string){
  (actor.d.spotted??=[]).push(id);
  if(actor.d.ready===id)delete actor.d.ready;
}
export async function stealthView(ctx:Context,tokenId:string,command?:StealthCommand,draw=false):Promise<StealthView|null>{
  const {tx,campaignId}=ctx;
  const [pin]=await tx.select().from(campaignRulesLocks).where(eq(campaignRulesLocks.campaignId,campaignId));
  if(!pin||!dndEditionForPackage(pin))return null;
  const [scene]=await tx.select({map:scenes}).from(scenes).innerJoin(tokens,eq(tokens.sceneId,scenes.id))
    .where(and(eq(tokens.id,tokenId),eq(scenes.campaignId,campaignId),isNull(scenes.archivedAt),isNull(tokens.deletedAt),
      ctx.manager?undefined:and(eq(tokens.ownerUserId,ctx.userId),eq(tokens.hidden,false))));
  if(!scene||(!ctx.manager&&!await isPlayerScene(tx,{id:scene.map.id,campaignId},ctx.userId)))return null;
  const map=scene.map;
  const projection=ctx.manager?null:await readPlayerSceneProjection(tx,map,ctx.userId);
  const sameFloor=await floorMatch(tx,campaignId,map.id);
  const all=(await units(tx,map.id)).filter(u=>sameFloor(tokenId,u.t.id));
  const actor=all.find(u=>u.t.id===tokenId);
  if(!actor||(!ctx.manager&&projection&&!projection.tokenIds.has(tokenId)))return null;
  if(!ctx.manager&&!await playerSheetControl(tx,campaignId,actor.t.characterId,ctx.userId))return null;
  const blocks=await readVisionBlockers(tx,map.id);
  const guards=all.filter(u=>u!==actor&&watching(u)&&(!projection||projection.tokenIds.has(u.t.id)))
    .map(u=>({u,...vision(map,blocks,u)}));
  const exposed=guards.some(g=>g.zone(actor.t)==='center');
  if(command){
    const {operation:op,target}=command;
    if(command.version!==actor.version||command.tokenVersion!==actor.t.version)throw new RulesFault(409,'STEALTH_STALE');
    if(op==='hide'||op==='ready'){
      if(!actor.t.ownerUserId)throw new RulesFault(409,'STEALTH_UNAVAILABLE');
      if(op==='hide'&&exposed)throw new RulesFault(409,'STEALTH_EXPOSED');
      if(op==='ready'){
        const guard=guards.find(g=>g.u.t.id===target);
        if(!guard||actor.d.total===undefined||await detects(tx,map,actor,guard.u,guard.zone(actor.t)))throw new RulesFault(409,'STEALTH_DETECTED');
      }
      const state=await tokenEconomy(ctx,tokenId);
      if(op==='ready'&&state&&!state.reaction)throw new RulesFault(409,'COMBAT_REACTION');
      if(state)await tokenEconomy(ctx,tokenId,{operation:op==='hide'&&state.cunning&&state.bonus?'bonus':'action',entryId:state.entryId,turn:state.turn,version:state.version});
      if(op==='hide'){
        reveal(actor);
        Object.assign(actor.d,await stats(tx,actor.t,campaignId,true));
        for(const guard of all.filter(watching)){
          if(await detects(tx,map,actor,guard,vision(map,blocks,guard).zone(actor.t)))spot(actor,guard.t.id);
        }
      }else actor.d.ready=target!;
    }else if(op==='reveal')reveal(actor);
    else if(op==='cancel')delete actor.d.ready;
    else {
      if(!ctx.manager||actor.t.ownerUserId)throw new RulesFault(403,'FORBIDDEN');
      if(op==='watch'||op==='neutral')actor.d.watch=op==='watch';
      else actor.d.bearing=(bearing(actor)+(op==='left'?315:45))%360;
    }
    await write(tx,actor);
    if(watching(actor))await noticeMovement(tx,map.id,[{previous:actor.t,token:actor.t}],[]);
    await tx.insert(auditEvents).values({campaignId,actorId:ctx.userId,targetId:tokenId,action:'stealth.'+op});
  }
  const observers:StealthView['observers']=[];
  for(const g of guards){
    const zone=g.zone(actor.t);
    const detected=actor.d.total===undefined?zone==='center'||zone==='edge':await detects(tx,map,actor,g.u,zone);
    observers.push({id:g.u.t.id,zone,detected,outer:draw?g.fan(55,projection?.canSeePoint):[],inner:draw?g.fan(25,projection?.canSeePoint):[]});
  }
  if(draw&&!actor.t.ownerUserId&&watching(actor)){
    const v=vision(map,blocks,actor);
    observers.push({id:actor.t.id,zone:'clear',detected:false,outer:v.fan(55),inner:v.fan(25)});
  }
  return {tokenId,tokenVersion:actor.t.version,version:actor.version,bearing:bearing(actor),watcher:watching(actor),exposed,
    roll:actor.d.roll??null,total:actor.d.total??null,ready:observers.find(g=>g.id===actor.d.ready&&!g.detected)?.id??null,observers};
}

// Check intermediate points as well as the destination, including when a guard patrols past a stationary hero.
export async function noticeMovement(tx:Transaction,sceneId:string,paths:{previous:Token;token:Token}[]=[],via:Point[]=[]){
  const [present]=await tx.select({id:tokenStealth.tokenId}).from(tokenStealth)
    .where(and(eq(tokenStealth.sceneId,sceneId),sql`${tokenStealth.data} ? 'total'`)).limit(1);
  if(!present)return;
  const [scene]=await tx.select().from(scenes).where(eq(scenes.id,sceneId));
  if(!scene)return;
  const sameFloor=await floorMatch(tx,scene.campaignId,sceneId);
  const all=await units(tx,sceneId);
  const blocks=await readVisionBlockers(tx,sceneId);
  for(const hero of all.filter(u=>u.t.ownerUserId&&!u.t.hidden&&u.d.total!==undefined)){
    let changed=false;
    for(const guard of all.filter(watching)){
      if(!sameFloor(hero.t.id,guard.t.id)||hero.d.spotted?.includes(guard.t.id))continue;
      const path=paths.find(p=>p.token.id===hero.t.id||p.token.id===guard.t.id);
      if(!path){
        if(!paths.length&&await detects(tx,scene,hero,guard,vision(scene,blocks,guard).zone(hero.t))){
          spot(hero,guard.t.id);changed=true;
        }
        continue;
      }
      const movingGuard=path.token.id===guard.t.id;
      const fixed=movingGuard?hero.t:guard.t;
      const sight=vision(scene,blocks,guard);
      let from:Point=path.previous;
      let edge=false,seen=false;
      for(const to of [...via,path.token]){
        const dx=to.x-from.x,dy=to.y-from.y;
        const length=Math.hypot(dx,dy);
        // Only sample the part of the segment that can enter this observer's radius.
        const near=length?((fixed.x-from.x)*dx+(fixed.y-from.y)*dy)/length:0;
        const start=Math.max(0,near-range),end=Math.min(length,near+range);
        if(end>=start){
          const n=Math.max(1,Math.ceil((end-start)*5));
          for(let k=0;k<=n;k++){
            const t=length?(start+(end-start)*k/n)/length:0;
            const p={x:from.x+t*dx,y:from.y+t*dy};
            const z=movingGuard?vision(scene,blocks,guard,p).zone(hero.t):sight.zone(p);
            if(z==='center'){seen=true;break}
            if(z==='edge')edge=true;
          }
        }
        if(seen)break;
        from=to;
      }
      if(seen||(edge&&await detects(tx,scene,hero,guard,'edge'))){spot(hero,guard.t.id);changed=true}
    }
    if(changed)await write(tx,hero);
  }
}

// Called inside the same transaction as the roll. A rejected attack rolls back the reveal.
export async function attackStealth(ctx:Context,characterId:string,input:RuleCommand){
  if(!input.actionId.includes('attack'))return false;
  const selected=input.boardTarget;
  const placements=await ctx.tx.select({t:tokens,state:tokenStealth,map:scenes}).from(tokens)
    .innerJoin(scenes,eq(scenes.id,tokens.sceneId)).leftJoin(tokenStealth,eq(tokens.id,tokenStealth.tokenId))
    .where(and(eq(scenes.campaignId,ctx.campaignId),isNull(tokens.deletedAt),
      selected?and(eq(scenes.id,selected.sceneId),sql`${tokens.id} in (${selected.sourceTokenId},${selected.targetTokenId})`)
        :and(eq(scenes.isActive,true),eq(tokens.characterId,characterId))));
  let advantage=false;
  for(const row of placements){
    if(row.t.characterId!==characterId||(selected&&row.t.id!==selected.sourceTokenId))continue;
    const source=unit(row.t,row.state);
    const other=placements.find(p=>p.t.id===selected?.targetTokenId);
    if(other){
      const target=unit(other.t,other.state);
      const blocks=await readVisionBlockers(ctx.tx,row.map.id);
      if(watching(source)&&target.d.total!==undefined&&
        !await detects(ctx.tx,row.map,target,source,vision(row.map,blocks,source).zone(target.t)))
        throw new RulesFault(409,'STEALTH_UNSEEN');
      if(watching(target)&&source.d.total!==undefined){
        advantage=!await detects(ctx.tx,row.map,source,target,vision(row.map,blocks,target).zone(source.t));
        if(input.ambush&&source.d.ready!==target.t.id)throw new RulesFault(409,'STEALTH_STALE');
      }
    }
    if(source.d.total!==undefined){reveal(source);await write(ctx.tx,source)}
  }
  if(input.ambush&&!advantage)throw new RulesFault(409,'STEALTH_DETECTED');
  return advantage;
}
