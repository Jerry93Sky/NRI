import { and, eq, isNull, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { campaignImportKinds,visibleToPlayer,type directorCommandSchema,type AdventureAudience } from '@nri/contracts/campaign-adventures';
import { db } from '../../db/index.js';
import { auditEvents,campaigns, scenes, tokens, users } from '../../db/schema.js';
import { lockCampaignActor,type Transaction } from '../../security/commandAccess.js';
import { lockOperationReceipt,saveOperationReceipt } from '../../security/operationReceipts.js';
import { invalidateSceneInitiative } from '../initiative/service.js';
import { insertNpcSheet } from './deploy.js';
import { emptyCampaignWorkspace,fault,instances,newInstanceMaterial,pinKey,type InstanceMaterial,type InstanceState } from './model.js';

import { readMasterMaterial } from '../master-studio/service.js';
import { materialDocumentSchema } from '@nri/contracts/master-studio';

async function activate(tx:Transaction,campaignId:string,sceneId:string) {
  const [scene]=await tx.select().from(scenes).where(and(eq(scenes.id,sceneId),eq(scenes.campaignId,campaignId),isNull(scenes.archivedAt))).for('update');
  if(!scene)fault('SCENE_UNAVAILABLE');
  if(scene.isActive)return undefined;
  await tx.update(scenes).set({isActive:false,version:sql`${scenes.version}+1`}).where(and(eq(scenes.campaignId,campaignId),eq(scenes.isActive,true)));
  await tx.update(scenes).set({isActive:true,published:true,version:scene.version+1}).where(eq(scenes.id,sceneId));
  return invalidateSceneInitiative(tx,campaignId,sceneId,'activate');
}
async function spawn(tx:Transaction,campaignId:string,encounter:InstanceMaterial,state:InstanceState){
  const sceneId=encounter.encounterSceneId;
  if(!sceneId)fault('SCENE_UNAVAILABLE');
  const [scene]=await tx.select().from(scenes).where(and(eq(scenes.campaignId,campaignId),eq(scenes.id,sceneId),isNull(scenes.archivedAt))).for('update');
  if(!scene)fault('SCENE_UNAVAILABLE');
  const records=[];
  for(const p of encounter.source.placements){
    if(p.kind==='SPAWN')continue;
    const appearance={width:p.scale??1,height:p.scale??1,rotation:p.rotation??0,
      borderColor:p.allegiance==='ALLY'?'#799c84':p.allegiance==='HOSTILE'?'#b96b5d':'#dec29a'};
    const position={x:Math.min(Math.max(0,scene.width/scene.gridSize-appearance.width),p.x/scene.gridSize),
      y:Math.min(Math.max(0,scene.height/scene.gridSize-appearance.height),p.y/scene.gridSize)};
    if(p.kind==='DECOR'){
      const [marker]=await tx.insert(tokens).values({sceneId,name:p.label.slice(0,48),...appearance,...position,
        color:'#947850',locked:true,hidden:p.hidden}).returning({id:tokens.id,version:tokens.version});
      records.push({...marker!,publication:'create' as const});
      continue;
    }
    const npc=state.materials.find(m=>p.npc&&pinKey(p.npc)===pinKey(m.source));
    if(!npc || npc.source.kind!=='NPC')fault('NPC_UNAVAILABLE',422);
    let characterId=npc.characterId;
    if(characterId && npc.source.characterSnapshot){
      const [used]=await tx.select({id:tokens.id}).from(tokens).where(eq(tokens.characterId,characterId)).limit(1);
      if(used)characterId=await insertNpcSheet(tx,campaignId,npc.source.characterSnapshot);
    }
    const [token]=await tx.insert(tokens).values({sceneId,name:(p.label||npc.source.title).slice(0,48),
      ...appearance,...position,
      color:'#b9784a',hidden:p.hidden,characterId,imageAssetId:npc.portraitAssetId??null,gmNote:(npc.working?.gmNotes??npc.source.gmNotes).slice(0,2000),
    }).returning({id:tokens.id,version:tokens.version});
    records.push({...token!,publication:'create' as const});
  }
  return {sceneId,records};
}
async function placePlayer(tx:Transaction,campaignId:string,m:InstanceMaterial,placementId:string,playerId:string) {
  const at=m.source.placements.find(p=>p.kind==='SPAWN' && p.id===placementId);
  if(!at||!m.encounterSceneId)fault('SPAWN_UNAVAILABLE',422);
  const [scene]=await tx.select().from(scenes).where(and(eq(scenes.id,m.encounterSceneId),eq(scenes.campaignId,campaignId),isNull(scenes.archivedAt))).for('update');
  if(!scene)fault('SCENE_UNAVAILABLE');
  const [existing]=await tx.select({id:tokens.id}).from(tokens).where(and(eq(tokens.sceneId,scene.id),eq(tokens.ownerUserId,playerId),isNull(tokens.deletedAt))).limit(1);
  if(existing)fault('PLAYER_ALREADY_ON_SCENE');
  const [player]=await tx.select({name:users.displayName}).from(users).where(eq(users.id,playerId));
  const [token]=await tx.insert(tokens).values({sceneId:scene.id,name:player!.name,ownerUserId:playerId,color:'#849a78',
    x:Math.min(at.x/scene.gridSize,Math.max(0,scene.width/scene.gridSize-1)),y:Math.min(at.y/scene.gridSize,Math.max(0,scene.height/scene.gridSize-1)),
    visionRadius:6,
  }).returning({id:tokens.id,version:tokens.version});
  return {sceneId:scene.id,records:[{...token!,publication:'create' as const}]};
}
export function mayRefresh(audiences:AdventureAudience[],playerId:string) {
  return audiences.some(a=>visibleToPlayer(a,playerId));
}
export async function runDirectorCommand(hash:string,campaignId:string,input:z.infer<typeof directorCommandSchema>){
  return db.transaction(async tx=>{
    const action=input.action;
    const audience=action.type==='REVEAL'||action.type==='CREATE_HANDOUT'?action.audience:action.type==='CHRONICLE'?action.entry.audience:undefined;
    const actor=await lockCampaignActor(tx,hash,campaignId,{strength:'no key update',otherUsers:action.type==='SPAWN_PLAYER'?[action.playerId]:audience?.scope==='SELECTED'?audience.users:[]});
    if('error' in actor || actor.role==='PLAYER')fault('FORBIDDEN',403);
    let [instance]=await tx.select().from(instances).where(eq(instances.campaignId,campaignId)).for('update');
    if(!instance&&(action.type==='IMPORT'||action.type==='CREATE_HANDOUT')){
      const [campaign]=await tx.select({title:campaigns.title}).from(campaigns).where(eq(campaigns.id,campaignId));
      [instance]=await tx.insert(instances).values({campaignId,state:emptyCampaignWorkspace(campaign!.title)}).returning();
    }
    if(!instance)fault('NOT_FOUND',404);
    const receipt=await lockOperationReceipt(tx,{actorId:actor.userId,campaignId,operationType:'adventure.direct',requestId:input.requestId},input);
    if(receipt.kind==='replay')return {replayed:true,version:instance.version};
    if(receipt.kind!=='new' || instance.version!==input.expectedVersion)fault('CONFLICT');
    if(audience?.scope==='SELECTED' && audience.users.some(id=>actor.roles.get(id)!=='PLAYER'))fault('INVALID_AUDIENCE',422);
    const state=instance.state;
    const affected:AdventureAudience[]=[];
    let activeScene:string|null=null;
    let tokenChanges:Awaited<ReturnType<typeof spawn>>|undefined;
    if(action.type==='CREATE_HANDOUT'){
      const {id,kind,title,publicText,gmNotes}=action;
      if(state.materials.length>=256)fault('ADVENTURE_LIMIT',413);
      if(state.materials.some(m=>m.id===id||m.source.id===id))fault('CONFLICT');
      const parsed=materialDocumentSchema.safeParse({kind,title,publicText,gmNotes,documentTemplate:'NOTE'});
      if(!parsed.success)fault('INVALID_REQUEST',400);
      const material=newInstanceMaterial({...parsed.data,id,revision:1,characterSnapshot:null});
      state.materials.push({...material,id,sessionOnly:true,audience:action.audience});
      affected.push(action.audience);
      if(Buffer.byteLength(JSON.stringify(state))>12*1024*1024)fault('ADVENTURE_LIMIT',413);
    }else if(action.type==='IMPORT'){
      const source=await readMasterMaterial(tx,actor.userId,action.id,action.revision);
      if(!source || source.archived)fault('MATERIAL_UNAVAILABLE',404);
      if(!(campaignImportKinds as readonly string[]).includes(source.kind))fault('IMPORT_KIND_UNSUPPORTED',422);
      if(state.materials.some(m=>m.source.id===source.id))fault('MATERIAL_ALREADY_PRESENT',409);
      if(state.materials.length>=256)fault('ADVENTURE_LIMIT',413);
      const material=newInstanceMaterial(source);
      if(action.place)material.layout={x:5,y:5,width:32,height:38,order:Math.min(100,Math.max(0,...state.materials.map(m=>m.layout?.order??0))+1)};
      state.materials.push(material);
      if(Buffer.byteLength(JSON.stringify(state))>12*1024*1024)fault('ADVENTURE_LIMIT',413);
    }else if(action.type==='ACTIVATE'){
      const node=state.nodes.find(n=>n.id===action.nodeId);
      if(!node)fault('UNKNOWN_NODE',422);
      state.currentNodeId=node.id;
      if(action.sceneId && !node.boards?.some(board=>board.id===action.sceneId))fault('UNKNOWN_SCENE',422);
      activeScene=action.sceneId??node.sceneId;
    }else if(action.type==='ENTRY_LAYOUT'){
      const entry=state.chronicle.find(e=>e.id===action.entryId);
      if(!entry)fault('UNKNOWN_REFERENCE',422);
      entry.layout=action.layout;
      if(entry.published)affected.push(entry.audience);
    }else if(action.type==='CHRONICLE'){
      const entry=action.entry;
      if(entry.nodeId&&!state.nodes.some(n=>n.id===entry.nodeId) || entry.related.some(id=>!state.materials.some(m=>m.id===id)))fault('UNKNOWN_REFERENCE',422);
      const index=state.chronicle.findIndex(e=>e.id===entry.id);
      if(index===-1){
        if(state.chronicle.length>=500)fault('CHRONICLE_LIMIT',422);
        state.chronicle.push(entry);
      }else{
        const previous=state.chronicle[index]!;
        if(previous.published)affected.push(previous.audience);
        state.chronicle[index]=entry;
      }
      if(entry.published)affected.push(entry.audience);
    }else{
      const material=state.materials.find(m=>m.id===action.materialId);
      if(!material)fault('UNKNOWN_MATERIAL',422);
      if(action.type==='ARCHIVE_MATERIAL'){
        affected.push(material.audience);
        material.archived=action.archived;
        if(action.archived)material.audience={scope:'GM'};
      }else if(material.archived){
        fault('MATERIAL_ARCHIVED',409);
      }else if(action.type==='EDIT_MATERIAL'){
        const old=material.working??material.source;
        material.history=[...(material.history??[]),{version:instance.version,title:old.title,publicText:old.publicText,gmNotes:old.gmNotes,
          documentTemplate:old.documentTemplate??material.source.documentTemplate??null}].slice(-8);
        material.working={...material.working,title:action.title,publicText:action.publicText,gmNotes:action.gmNotes,...(action.documentTemplate?{documentTemplate:action.documentTemplate}:{})};
        if(Buffer.byteLength(JSON.stringify(state))>12*1024*1024)fault('ADVENTURE_LIMIT',413);
        affected.push(material.audience);
      }else if(action.type==='PIN'){
        material.pinned=action.pinned;
      }else if(action.type==='REVEAL'){
        affected.push(material.audience,action.audience);
        material.audience=action.audience;
      }else if(action.type==='LAYOUT'){
        material.layout=action.layout;affected.push(material.audience);
      }else if(action.type==='QUEST'){
        if(material.source.kind!=='QUEST')fault('NOT_A_QUEST',422);
        material.stage=action.stage;material.goals=action.goals;affected.push(material.audience);
      }else if(action.type==='SPAWN_PLAYER'){
        if(actor.roles.get(action.playerId)!=='PLAYER')fault('INVALID_AUDIENCE',422);
        tokenChanges=await placePlayer(tx,campaignId,material,action.placementId,action.playerId);
      }else{
        if(material.source.kind!=='ENCOUNTER')fault('NOT_AN_ENCOUNTER',422);
        if(!material.launched){
          tokenChanges=await spawn(tx,campaignId,material,state);
          material.launched=true;
        }
        activeScene=material.encounterSceneId;
        const node=state.nodes.find(n=>n.materials.includes(material.id));
        if(node)state.currentNodeId=node.id;
      }
    }
    const initiativeVersion=activeScene?await activate(tx,campaignId,activeScene):undefined;
    const version=instance.version+1;
    await tx.update(instances).set({state,version}).where(eq(instances.campaignId,campaignId));
    await tx.insert(auditEvents).values({campaignId,actorId:actor.userId,action:'adventure.'+action.type.toLowerCase(),targetId:instance.publicationId});
    await saveOperationReceipt(tx,receipt,[campaignId]);
    return {replayed:false,version,activeScene,initiativeVersion,tokenChanges,affected};
  });
}
