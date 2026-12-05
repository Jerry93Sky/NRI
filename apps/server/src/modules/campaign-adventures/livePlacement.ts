import { createHash,randomUUID } from 'node:crypto';
import { and,eq,isNull,sql } from 'drizzle-orm';
import type { LivePlacement } from '@nri/contracts/campaign-adventures';
import type { Material } from '@nri/contracts/master-studio';
import { blankItem,itemDocumentSchema } from '@nri/contracts/item-studio';
import { db } from '../../db/index.js';
import { assets,auditEvents,campaignRulesLocks,characters,sceneLayers,sceneObjects,scenes,tokens } from '../../db/schema.js';
import { lockCampaignActor } from '../../security/commandAccess.js';
import { lockOperationReceipt,saveOperationReceipt } from '../../security/operationReceipts.js';
import { checkItemDraft,getPublishedItemForGrant } from '../item-studio/service.js';
import { grantHeld,characterHolder } from '../inventory/service.js';
import { placeLiveStock } from '../item-exchange/sites.js';
import { assertSelectablePin,getCharacter,type CampaignContext } from '../characters/persistence.js';
import { manualSheet } from '../characters/builtInPackages.js';
import { readMasterMaterial } from '../master-studio/service.js';
import { insertNpcSheet } from './deploy.js';
import { cleanRolledBackMedia,storeMedia } from './maps.js';
import { fault } from './model.js';

type Scene=typeof scenes.$inferSelect;
type Point={x:number;y:number};
type TokenChange={id:string;version:number;publication:'create'|'update'};
type ObjectChange={id:string;version:number;layerId:string};
type Result={tokens:TokenChange[];objects:ObjectChange[];characters:string[]};

async function sourceMaterial(ctx:CampaignContext,id:string,revision:number) {
  const [head,source]=await Promise.all([
    readMasterMaterial(ctx.tx,ctx.userId,id),readMasterMaterial(ctx.tx,ctx.userId,id,revision),
  ]);
  if(!head||head.archived||!source||source.archived)fault('MATERIAL_UNAVAILABLE',404);
  return source;
}
function fit(scene:Scene,point:Point,w=0,h=w) {
  return {x:Math.min(Math.max(0,scene.width-w),Math.max(0,point.x)),y:Math.min(Math.max(0,scene.height-h),Math.max(0,point.y))};
}
async function imageAsset(ctx:CampaignContext,material:Material,category:'TOKEN'|'DECORATION',files:string[]) {
  if(!material.image)return null;
  const bytes=Buffer.from(material.image.slice('data:image/webp;base64,'.length),'base64');
  const checksum=createHash('sha256').update(bytes).digest('hex');
  const [existing]=await ctx.tx.select({id:assets.id}).from(assets)
    .where(and(eq(assets.campaignId,ctx.campaignId),eq(assets.checksum,checksum),eq(assets.category,category))).for('share').limit(1);
  if(existing)return existing.id;
  const storageKey=await storeMedia(bytes,files);
  const [asset]=await ctx.tx.insert(assets).values({campaignId:ctx.campaignId,name:material.title+'.webp',category,
    uploaderId:ctx.userId,storageKey,mediaType:'image/webp',size:bytes.length,checksum}).returning({id:assets.id});
  return asset!.id;
}
type TokenOptions={name:string;point:Point;hidden:boolean;characterId?:string|null;manualCharacter?:boolean;ownerUserId?:string|null;imageAssetId?:string|null;
  note?:string;rotation?:number;scale?:number};
async function addToken(ctx:CampaignContext,scene:Scene,options:TokenOptions):Promise<TokenChange> {
  const size=options.scale??1,position=fit(scene,options.point,size*scene.gridSize/2);
  const [row]=await ctx.tx.insert(tokens).values({sceneId:scene.id,name:options.name.slice(0,48),x:position.x/scene.gridSize,y:position.y/scene.gridSize,color:'#b9784a',
    width:size,height:size,rotation:options.rotation??0,hidden:options.hidden,imageAssetId:options.imageAssetId??null,
    characterId:options.characterId??null,manualCharacter:options.manualCharacter??false,ownerUserId:options.ownerUserId??null,gmNote:(options.note??'').slice(0,2000),
  }).returning({id:tokens.id,version:tokens.version});
  return {...row!,publication:'create'};
}
async function npc(ctx:CampaignContext,scene:Scene,material:Material,options:TokenOptions,files:string[]) {
  if(material.kind!=='NPC')fault('NPC_UNAVAILABLE',422);
  const snapshot=material.characterSnapshot;
  const [locked]=snapshot?await ctx.tx.select().from(campaignRulesLocks)
    .where(eq(campaignRulesLocks.campaignId,ctx.campaignId)).for('share').limit(1):[];
  const authored=Boolean(snapshot&&locked&&locked.digest===snapshot.pin.digest&&locked.packageId===snapshot.pin.packageId
    &&locked.version===snapshot.pin.version&&locked.formatVersion===snapshot.pin.formatVersion&&locked.semanticsVersion===snapshot.pin.semanticsVersion);
  if(authored&&snapshot)await assertSelectablePin(ctx.tx,ctx.userId,snapshot.pin,true);
  const characterId=await insertNpcSheet(ctx.tx,ctx.campaignId,authored&&snapshot?snapshot:{...manualSheet,name:options.name});
  return addToken(ctx,scene,{...options,note:material.gmNotes,
    characterId,manualCharacter:!authored,
    imageAssetId:await imageAsset(ctx,material,'TOKEN',files)});
}
async function decoration(ctx:CampaignContext,scene:Scene,point:Point,title:string,assetId:string|null,hidden:boolean):Promise<ObjectChange> {
  const [layer]=await ctx.tx.select().from(sceneLayers).where(and(eq(sceneLayers.sceneId,scene.id),eq(sceneLayers.kind,'OBJECTS'))).for('share').limit(1);
  if(!layer||layer.locked)fault('LAYER_UNAVAILABLE',422);
  const size=scene.gridSize*2,position=fit(scene,{x:point.x-size/2,y:point.y-size/2},size);
  const [object]=await ctx.tx.insert(sceneObjects).values({sceneId:scene.id,layerId:layer.id,createdBy:ctx.userId,...position,
    width:size,height:size,kind:assetId?'IMAGE':'TEXT',text:assetId?null:title,assetId,visible:!hidden,
  }).returning({id:sceneObjects.id,layerId:sceneObjects.layerId,version:sceneObjects.version});
  return object!;
}
async function manualCharacter(ctx:CampaignContext,scene:Scene,id:string,version:number,result:Result) {
  const [token]=await ctx.tx.select().from(tokens).where(and(eq(tokens.sceneId,scene.id),eq(tokens.id,id),isNull(tokens.deletedAt))).for('update').limit(1);
  if(!token)fault('NOT_FOUND',404);
  if(token.characterId)fault('SHEET_ALREADY_LINKED');
  if(token.version!==version)fault('REVISION_CONFLICT');
  const [character]=await ctx.tx.insert(characters).values({...manualSheet.pin,campaignId:ctx.campaignId,
    kind:token.ownerUserId?'PC':'NPC',ownerUserId:token.ownerUserId,name:token.name,formId:manualSheet.formId,values:manualSheet.values,
  }).returning({id:characters.id});
  const [updated]=await ctx.tx.update(tokens).set({characterId:character!.id,manualCharacter:true,version:version+1}).where(eq(tokens.id,token.id))
    .returning({id:tokens.id,version:tokens.version});
  result.tokens.push({...updated!,publication:'update'});
  result.characters.push(character!.id);
}
async function item(ctx:CampaignContext,scene:Scene,source:Extract<LivePlacement['source'],{kind:'ITEM'|'MANUAL_ITEM'}>,result:Result) {
  if(source.target.kind==='CHARACTER'){
    const character=await getCharacter(ctx,source.target.characterId);
    if(character.archivedAt)fault('NOT_FOUND',404);
  }
  let stock:{definitionId:string;revision:number;quantity:number};
  let name:string;
  if(source.kind==='MANUAL_ITEM'){
    name=source.title;
    const definitionId=randomUUID();
    const parsed=itemDocumentSchema.safeParse({...blankItem(name),description:source.description,stackable:source.quantity>1});
    if(!parsed.success)fault('INVALID_REQUEST',400);
    const document=parsed.data;
    await checkItemDraft(ctx.tx,ctx.userId,document,true);
    const data=JSON.stringify(document);
    await ctx.tx.execute(sql`INSERT INTO item_definitions(id,owner_id,campaign_id,document) VALUES(${definitionId},${ctx.userId},${ctx.campaignId},${data}::jsonb)`);
    await ctx.tx.execute(sql`INSERT INTO item_revisions(definition_id,revision,document) VALUES(${definitionId},1,${data}::jsonb)`);
    stock={definitionId,revision:1,quantity:source.quantity};
  }else{
    const document=await getPublishedItemForGrant(ctx.tx,ctx.userId,source.id,source.revision,{campaignId:ctx.campaignId});
    name=document.title;
    stock={definitionId:source.id,revision:source.revision,quantity:source.quantity};
  }
  if(source.target.kind==='CHARACTER'){
    await grantHeld(ctx,characterHolder(source.target.characterId),stock.definitionId,stock.revision,stock.quantity);
    result.characters.push(source.target.characterId);
  }else result.objects.push(await placeLiveStock(ctx,scene.id,name,[stock],source.target.point));
}

async function placeFromLibrary(ctx:CampaignContext,scene:Scene,source:Extract<LivePlacement['source'],{kind:'MATERIAL'}>,result:Result,files:string[]) {
  const material=await sourceMaterial(ctx,source.id,source.revision);
  const point=source.point??{x:scene.width/2,y:scene.height/2};
  if(material.kind==='NPC'){
    result.tokens.push(await npc(ctx,scene,material,{name:material.title,point,hidden:source.hidden},files));
  }else if(material.kind==='IMAGE'){
    const asset=await imageAsset(ctx,material,'DECORATION',files);
    if(!asset)fault('IMAGE_REQUIRED',422);
    result.objects.push(await decoration(ctx,scene,point,material.title,asset,source.hidden));
  }else if(material.kind==='NPC_GROUP'){
    if(!material.links.length||material.links.length>24)fault('GROUP_UNAVAILABLE',422);
    for(const [i,pin] of material.links.entries()){
      const member=await sourceMaterial(ctx,pin.id,pin.revision);
      result.tokens.push(await npc(ctx,scene,member,{name:member.title,point:{x:point.x+(i%5)*scene.gridSize,y:point.y+Math.floor(i/5)*scene.gridSize},hidden:source.hidden},files));
    }
  }else if(material.kind==='ENCOUNTER'){
    const first=material.placements[0],offset=source.point&&first?{x:source.point.x-first.x,y:source.point.y-first.y}:{x:0,y:0};
    for(const p of material.placements) {
      if(p.kind==='SPAWN')continue;
      const target={x:p.x+offset.x,y:p.y+offset.y},hidden=source.hidden||p.hidden;
      if(p.npc){
        const member=await sourceMaterial(ctx,p.npc.id,p.npc.revision);
        result.tokens.push(await npc(ctx,scene,member,{name:p.label,point:target,hidden,scale:p.scale??1,rotation:p.rotation??0},files));
      }else result.objects.push(await decoration(ctx,scene,target,p.label,null,hidden));
    }
    if(material.loot)result.objects.push(await placeLiveStock(ctx,scene.id,material.loot.name,material.loot.stock,point,{hidden:source.hidden,closed:true}));
    if(!result.tokens.length&&!result.objects.length)fault('ENCOUNTER_HAS_NO_PLACEMENTS',422);
  }else fault('PLACEMENT_UNSUPPORTED',422);
}

export async function placeLive(hash:string,campaignId:string,request:LivePlacement,cleanupFailure:()=>void) {
  const files:string[]=[];
  try{
    return await db.transaction(async tx=>{
      const scope=await lockCampaignActor(tx,hash,campaignId,{strength:'no key update'});
      if('error' in scope)fault(scope.error,scope.error==='UNAUTHENTICATED'?401:403);
      if(scope.role==='PLAYER')fault('FORBIDDEN',403);
      const [scene]=await tx.select().from(scenes).where(and(eq(scenes.campaignId,campaignId),eq(scenes.id,request.sceneId),isNull(scenes.archivedAt))).for('update').limit(1);
      if(!scene)fault('SCENE_UNAVAILABLE',404);
      const result:Result={tokens:[],objects:[],characters:[]};
      const receipt=await lockOperationReceipt(tx,{actorId:scope.userId,campaignId,operationType:'adventure.place_live',requestId:request.requestId},request);
      if(receipt.kind==='replay')return {scene,result,replayed:true};
      if(receipt.kind!=='new')fault('CONFLICT');
      const ctx:CampaignContext={tx,userId:scope.userId,campaignId,tokenHash:hash,manager:true,members:scope.roles};
      const {source}=request;
      if(source.kind==='MANUAL_SHEET')await manualCharacter(ctx,scene,source.id,source.version,result);
      else if(source.kind==='CHARACTER'){
        const row=await getCharacter(ctx,source.id);
        if(row.archivedAt)fault('NOT_FOUND',404);
        result.tokens.push(await addToken(ctx,scene,{name:row.name,characterId:row.id,manualCharacter:row.packageId===manualSheet.pin.packageId,ownerUserId:row.ownerUserId,
          point:source.point??{x:scene.width/2,y:scene.height/2},hidden:source.hidden}));
      }else if(source.kind==='MATERIAL')await placeFromLibrary(ctx,scene,source,result,files);
      else await item(ctx,scene,source,result);
      await tx.insert(auditEvents).values({campaignId,actorId:scope.userId,action:'adventure.place_live',targetId:scene.id,detail:source.kind});
      await saveOperationReceipt(tx,receipt,[scene.id]);
      return {scene,result,replayed:false};
    });
  }catch(e){if(files.length)await cleanRolledBackMedia(files).catch(cleanupFailure);throw e;}
}
