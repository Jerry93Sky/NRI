import {seedEncounterLoot} from '../item-exchange/sites.js';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { adventureDeploySchema } from '@nri/contracts/campaign-adventures';
import type { CharacterPackagePin } from '@nri/contracts/characters';
import type { MasterCharacterSnapshot } from '@nri/contracts/master-studio';
import { db } from '../../db/index.js';
import { auditEvents,campaigns,memberships,campaignRulesLocks,characters,scenes } from '../../db/schema.js';
import { lockCampaignActor,lockCommandSession,commandSessionIsActive,type Transaction } from '../../security/commandAccess.js';
import { lockOperationReceipt,saveOperationReceipt } from '../../security/operationReceipts.js';
import { assertSelectablePin } from '../characters/persistence.js';
import { readOwnedRelease } from '../adventures/publication.js';
import { attachPreparedWorkspace,instantiate,instances,fault,type InstanceState } from './model.js';
import { cleanRolledBackMedia,createAdventureScenes,createNpcPortraits } from './maps.js';

function samePin(a:{packageId:string;version:string;formatVersion:number;semanticsVersion:number;digest:string},b:CharacterPackagePin) {
  return a.packageId===b.packageId && a.version===b.version && a.formatVersion===b.formatVersion &&
    a.semanticsVersion===b.semanticsVersion && a.digest===b.digest;
}
export async function insertNpcSheet(tx:Transaction,campaignId:string,snapshot:MasterCharacterSnapshot) {
  const {pin,name,formId,values}=snapshot;
  const [record]=await tx.insert(characters).values({...pin,campaignId,kind:'NPC',name,formId,values}).returning({id:characters.id});
  return record!.id;
}
async function applyRules(tx:Transaction,campaignId:string,ownerId:string,pin:CharacterPackagePin|null,state:InstanceState){
  const sheets=state.materials.flatMap(m=>m.source.characterSnapshot?[m.source.characterSnapshot]:[]);
  const required=pin??sheets[0]?.pin;
  if(!required)return;
  if(sheets.some(s=>!samePin(s.pin,required)))fault('INCOMPATIBLE_RULES');
  const [existing]=await tx.select().from(campaignRulesLocks).where(eq(campaignRulesLocks.campaignId,campaignId));
  if(existing && !samePin(existing,required))fault('INCOMPATIBLE_RULES');
  if(!existing) {
    await assertSelectablePin(tx,ownerId,required);
    await tx.insert(campaignRulesLocks).values({...required,campaignId,setByUserId:ownerId});
  }
  for(const material of state.materials) {
    if(material.source.characterSnapshot) material.characterId=await insertNpcSheet(tx,campaignId,material.source.characterSnapshot);
  }
}
let running=0;
export async function deployAdventure(hash:string,id:string,revision:number,input:z.infer<typeof adventureDeploySchema>,onCleanupFailure:()=>void) {
  if(running>=2)fault('DEPLOY_BUSY',503);
  running++;
  const files:string[]=[];
  try {
    return await db.transaction(async tx=>{
      const session=await lockCommandSession(tx,hash);
      if(!session)fault('UNAUTHENTICATED',401);
      const ownerId=session.userId;
      if(input.campaignId){
        const actor=await lockCampaignActor(tx,hash,input.campaignId,{strength:'no key update'});
        if('error' in actor || actor.role==='PLAYER')fault('FORBIDDEN',403);
      }
      const receipt=await lockOperationReceipt(tx,{actorId:ownerId,campaignId:null,operationType:'adventure.deploy',requestId:input.requestId},
        {id,revision,title:input.title,campaignId:input.campaignId});
      if(receipt.kind==='replay'){
        const campaignId=receipt.resultIds[0]!;
        const actor=await lockCampaignActor(tx,hash,campaignId);
        if('error' in actor || actor.role==='PLAYER')fault('FORBIDDEN',403);
        return {campaignId,replayed:true};
      }
      if(receipt.kind!=='new')fault('CONFLICT');
      // Keep the identity on the installed instance after general-purpose receipts expire.
      const [old]=await tx.select({campaignId:instances.campaignId,state:instances.state}).from(instances)
        .where(sql`${instances.state}->'deployment'->>'actorId'=${ownerId} and ${instances.state}->'deployment'->>'requestId'=${input.requestId}`).limit(1);
      if(old){
        if(old.state.deployment?.digest!==receipt.payloadDigest)fault('CONFLICT');
        const actor=await lockCampaignActor(tx,hash,old.campaignId);
        if('error' in actor||actor.role==='PLAYER')fault('FORBIDDEN',403);
        await saveOperationReceipt(tx,receipt,[old.campaignId]);
        return {campaignId:old.campaignId,replayed:true};
      }
      const release=await readOwnedRelease(tx,ownerId,id,revision);
      if(!release)fault('RELEASE_NOT_FOUND',404);
      const state=instantiate(release.document,release.materials);
      state.deployment={actorId:ownerId,requestId:input.requestId,digest:receipt.payloadDigest};
      let campaignId=input.campaignId;
      let preparation:typeof instances.$inferSelect|undefined;
      if(campaignId){
        const [existing]=await tx.select().from(instances).where(eq(instances.campaignId,campaignId));
        if(existing?.publicationId)fault('ADVENTURE_ALREADY_INSTALLED');
        preparation=existing;
      }else{
        const [row]=await tx.insert(campaigns).values({ownerId,title:(input.title??state.title).slice(0,80)}).returning({id:campaigns.id});
        campaignId=row!.id;
        await tx.insert(memberships).values({campaignId,userId:ownerId,role:'OWNER'});
      }
      await applyRules(tx,campaignId,ownerId,release.document.rulesPin,state);
      await createNpcPortraits(tx,campaignId,ownerId,state,files);
      await createAdventureScenes(tx,campaignId,ownerId,release.document,state,files);
      for(const material of state.materials){
        const loot=material.source.loot;
        if(!loot||!material.encounterSceneId)continue;
        await seedEncounterLoot({tx,userId:ownerId,campaignId,tokenHash:hash,manager:true,members:new Map([[ownerId,'OWNER']])},
          material.encounterSceneId,loot.name,loot.stock);
      }
      const [active]=await tx.select({id:scenes.id}).from(scenes).where(and(eq(scenes.campaignId,campaignId),eq(scenes.isActive,true),isNull(scenes.archivedAt)));
      const start=state.nodes.find(n=>n.id===state.currentNodeId)?.sceneId;
      if(start&&!active)await tx.update(scenes).set({isActive:true,published:true}).where(eq(scenes.id,start));
      if(!await commandSessionIsActive(tx,hash))fault('UNAUTHENTICATED',401);
      const installed={publicationId:release.id,adventureId:id,revision,state};
      if(preparation){
        attachPreparedWorkspace(state,preparation.state);
        await tx.update(instances).set({...installed,version:preparation.version+1}).where(eq(instances.campaignId,campaignId));
      }else await tx.insert(instances).values({campaignId,...installed});
      await tx.insert(auditEvents).values({campaignId,actorId:ownerId,action:'adventure.deployed',targetId:release.id});
      await saveOperationReceipt(tx,receipt,[campaignId]);
      return {campaignId,replayed:false};
    });
  }catch(error){
    await cleanRolledBackMedia(files).catch(onCleanupFailure);
    throw error;
  }finally{running--;}
}
