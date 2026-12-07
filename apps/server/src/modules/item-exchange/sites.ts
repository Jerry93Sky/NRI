import { and,eq,isNull,sql } from 'drizzle-orm';
import type { ExchangeCommand,ExchangeSite,SiteKind,SiteAccess,ExchangeQuery } from '@nri/contracts/item-exchange';
import {scenes,sceneObjects,sceneLayers,tokens} from '../../db/schema.js';
import type {CampaignContext} from '../characters/persistence.js';
import {grantHeld,transferHeld,listHeld,type Holder} from '../inventory/service.js';
import {readPlayerSceneProjection} from '../visibility/projection.js';
import { compatibleItemPins, equalRulesPins } from '../rulesets/dndVersionCompatibility.js';
import {controlled,characterHolder,rows,reject,manager,lot,offered,changeCurrency} from './common.js';

type Site={id:string;campaign_id:string;object_id:string;name:string;kind:SiteKind;access:SiteAccess;granted:string[];reach:number;version:number;treasury:Record<string,number>;scene_id:string;x:number;y:number;width:number;height:number;public_object:boolean};
type SiteCommand=Extract<ExchangeCommand,{type:'place'|'access'|'stock'|'deposit'|'take'|'drop'|'sell'|'purchase'}>;
export type MapChange={scene:{id:string;campaignId:string;isActive:boolean};object:{id:string;layerId:string;version:number}};

async function siteRows(ctx:CampaignContext,sceneId?:string,objectId?:string,siteId?:string){
  return rows<Site>(ctx,sql`SELECT e.*,o.scene_id,o.x,o.y,o.width,o.height,
    (o.visible AND l.visible_to_players AND l.kind<>'GM') AS public_object
    FROM item_exchange_sites e JOIN scene_objects o ON o.id=e.object_id JOIN scene_layers l ON l.id=o.layer_id
    JOIN scenes s ON s.id=o.scene_id AND s.campaign_id=e.campaign_id
    WHERE e.campaign_id=${ctx.campaignId} AND o.deleted_at IS NULL AND s.archived_at IS NULL
    ${sceneId?sql`AND s.id=${sceneId}`:sql``} ${objectId?sql`AND o.id=${objectId}`:sql``} ${siteId?sql`AND e.id=${siteId}`:sql``}
    ORDER BY e.name,e.id FOR SHARE OF s,o,l`);
}
async function sceneFor(ctx:CampaignContext,id:string){
  const [scene]=await ctx.tx.select().from(scenes).where(and(eq(scenes.id,id),eq(scenes.campaignId,ctx.campaignId),isNull(scenes.archivedAt))).for('share');
  if(!scene||(!ctx.manager&&!scene.isActive))return reject('NOT_FOUND',404);
  return scene;
}
async function placements(ctx:CampaignContext,sceneId:string,characterId:string){
  await controlled(ctx,characterId);
  return ctx.tx.select().from(tokens).where(and(eq(tokens.sceneId,sceneId),eq(tokens.characterId,characterId),eq(tokens.hidden,false),isNull(tokens.deletedAt))).for('share');
}
async function nearby(ctx:CampaignContext,scene:Awaited<ReturnType<typeof sceneFor>>,cs:Site[],characterId?:string){
  if(ctx.manager)return cs;
  if(!characterId)return [];
  const visible=await readPlayerSceneProjection(ctx.tx,scene,ctx.userId);
  const known=visible?new Set(visible.objects.map(o=>o.id)):null;
  const markers=await placements(ctx,scene.id,characterId);
  return cs.filter(s=>s.public_object&&(!known||known.has(s.object_id))&&markers.some(t=>{
    const dx=Math.max(s.x-t.x*scene.gridSize,0,t.x*scene.gridSize-s.x-s.width);
    const dy=Math.max(s.y-t.y*scene.gridSize,0,t.y*scene.gridSize-s.y-s.height);
    return Math.hypot(dx,dy)<=s.reach*scene.gridSize;
  }));
}
function allowed(ctx:CampaignContext,s:Site,c?:string){
  return ctx.manager||s.access==='PARTY'||(s.access==='GRANTED'&&!!c&&s.granted.includes(c));
}
const holder=(s:Site):Holder=>({kind:s.kind,id:s.id});
export async function visibleSites(ctx:CampaignContext,q:ExchangeQuery):Promise<ExchangeSite[]>{
  if(!q.sceneId)return [];
  const scene=await sceneFor(ctx,q.sceneId);
  const sites=await nearby(ctx,scene,await siteRows(ctx,q.sceneId,q.objectId),q.characterId);
  const views:ExchangeSite[]=[];
  for(const s of sites){
    const available=allowed(ctx,s,q.characterId);
    views.push({id:s.id,version:s.version,objectId:s.object_id,name:s.name,kind:s.kind,access:ctx.manager?s.access:(available?'PARTY':'CLOSED'),reach:s.reach,
      characterIds:ctx.manager?s.granted:[],available,contents:available?(await listHeld(ctx,holder(s))).filter(i=>!i.parentId).map(lot):[],
      ...(ctx.manager&&s.kind==='MERCHANT'?{treasury:s.treasury}:{})});
  }
  return views;
}

async function addSite(ctx:CampaignContext,objectId:string,name:string,kind:SiteKind){
  const obj=await rows<{id:string}>(ctx,sql`SELECT o.id FROM scene_objects o JOIN scenes s ON s.id=o.scene_id
    WHERE o.id=${objectId} AND s.campaign_id=${ctx.campaignId} AND o.deleted_at IS NULL AND s.archived_at IS NULL FOR SHARE OF o,s`);
  if(!obj.length)return reject('NOT_FOUND',404);
  const [row]=await rows<{id:string}>(ctx,sql`INSERT INTO item_exchange_sites(campaign_id,object_id,name,kind)
    VALUES(${ctx.campaignId},${objectId},${name},${kind}) ON CONFLICT(object_id) DO NOTHING RETURNING id`);
  if(!row)return reject('SITE_ALREADY_LINKED');
  return row.id;
}
export async function seedAdventureChest(ctx:CampaignContext,objectId:string,name:string,stock:{definitionId:string;revision:number;quantity:number}[]){
  manager(ctx);const id=await addSite(ctx,objectId,name,'CHEST');
  for(const entry of stock)await grantHeld(ctx,{id,kind:'CHEST'},entry.definitionId,entry.revision,entry.quantity,{archivedRelease:true});
  return id;
}
export async function seedEncounterLoot(ctx:CampaignContext,sceneId:string,name:string,stock:{definitionId:string;revision:number;quantity:number}[]){
  manager(ctx);
  const map=await marker(ctx,sceneId,'▣');
  return seedAdventureChest(ctx,map.object.id,name,stock);
}
export async function placeLiveStock(ctx:CampaignContext,sceneId:string,name:string,stock:{definitionId:string;revision:number;quantity:number}[],
  point?:{x:number;y:number},options?:{hidden:boolean;closed:boolean}){
  manager(ctx);
  const map=await marker(ctx,sceneId,'◇',undefined,point,options?.hidden);
  const id=await addSite(ctx,map.object.id,name,'CHEST');
  if(!options?.closed)await ctx.tx.execute(sql`UPDATE item_exchange_sites SET access='PARTY' WHERE id=${id}`);
  for(const entry of stock)await grantHeld(ctx,{id,kind:'CHEST'},entry.definitionId,entry.revision,entry.quantity);
  return map.object;
}
async function marker(ctx:CampaignContext,sceneId:string,title:string,characterId?:string,point?:{x:number;y:number},hidden=false):Promise<MapChange>{
  const scene=await sceneFor(ctx,sceneId);
  const [layer]=await ctx.tx.select().from(sceneLayers).where(and(eq(sceneLayers.sceneId,scene.id),eq(sceneLayers.kind,'OBJECTS'))).for('share');
  if(!layer||layer.locked||!layer.visibleToPlayers)return reject('LAYER_UNAVAILABLE');
  const token=characterId?(await placements(ctx,scene.id,characterId))[0]:null;
  if(characterId&&!token)return reject('PLACE_CHARACTER_FIRST');
  const size=scene.gridSize;
  const occupied=token?[]:await siteRows(ctx,scene.id);
  const columns=Math.max(1,Math.floor(scene.width/size));
  const total=columns*Math.max(1,Math.floor(scene.height/size));
  const center=Math.min(total-1,Math.floor(scene.height/size/2)*columns+Math.floor(columns/2));
  let cell=center;
  for(let offset=0;offset<Math.min(total,occupied.length+1);offset++){
    cell=(center+offset)%total;
    if(!occupied.some(o=>Math.floor((o.x+o.width/2)/size)===cell%columns&&Math.floor((o.y+o.height/2)/size)===Math.floor(cell/columns)))break;
  }
  const centerX=point?.x??(token?token.x*size:(cell%columns+.5)*size);
  const centerY=point?.y??(token?token.y*size:(Math.floor(cell/columns)+.5)*size);
  const [object]=await ctx.tx.insert(sceneObjects).values({sceneId:scene.id,layerId:layer.id,createdBy:ctx.userId,kind:'TEXT',
    x:Math.max(0,Math.min(scene.width-size,centerX-size/2)),y:Math.max(0,Math.min(scene.height-size,centerY-size/2)),
    width:size,height:size,text:title,color:'#ddb979',visible:!hidden}).returning({id:sceneObjects.id,layerId:sceneObjects.layerId,version:sceneObjects.version});
  if(!object)throw Error('Missing map placement');
  return {scene,object};
}

export async function siteCommand(ctx:CampaignContext,c:SiteCommand):Promise<{id:string;map?:MapChange}>{
  if(c.type==='place'){
    manager(ctx);await sceneFor(ctx,c.sceneId);
    if(c.objectId){
      const [match]=await ctx.tx.select({id:sceneObjects.id}).from(sceneObjects).where(and(eq(sceneObjects.sceneId,c.sceneId),eq(sceneObjects.id,c.objectId),isNull(sceneObjects.deletedAt))).for('share');
      if(!match)return reject('NOT_FOUND',404);
      return {id:await addSite(ctx,c.objectId,c.name,c.kind)};
    }
    const map=await marker(ctx,c.sceneId,c.kind==='MERCHANT'?'⚖':'▣');
    return {id:await addSite(ctx,map.object.id,c.name,c.kind),map};
  }
  if(c.type==='drop'){
    if(!c.lines.length)return reject('EMPTY_SELECTION',422);
    const from=characterHolder(c.characterId);
    await controlled(ctx,c.characterId);
    await offered(ctx,from,c.lines);
    const map=await marker(ctx,c.sceneId,'◇',c.characterId);
    const id=await addSite(ctx,map.object.id,'◇','CHEST');
    await ctx.tx.execute(sql`UPDATE item_exchange_sites SET access='PARTY' WHERE id=${id}`);
    for(const l of c.lines)await transferHeld(ctx,from,{id,kind:'CHEST'},l.itemId,l.version,l.quantity);
    return {id,map};
  }
  const [s]=await siteRows(ctx,undefined,undefined,c.siteId);
  if(!s)return reject('NOT_FOUND',404);
  if(c.type==='access'){
    manager(ctx);if(s.version!==c.version)return reject('REVISION_CONFLICT');
    for(const char of new Set(c.characterIds))await controlled(ctx,char);
    await ctx.tx.execute(sql`UPDATE item_exchange_sites SET access=${c.access},granted=ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(c.characterIds)}::jsonb)::uuid),reach=${c.reach}, version=version+1 WHERE id=${s.id}`);
    return {id:s.id};
  }
  if(c.type==='stock'){
    manager(ctx);return {id:await grantHeld(ctx,holder(s),c.definitionId,c.revision,c.quantity)};
  }
  const person=await controlled(ctx,c.characterId),bag=characterHolder(person.id);
  if(!ctx.manager){
    const scene=await sceneFor(ctx,s.scene_id);
    if(!(await nearby(ctx,scene,[s],person.id)).length||!allowed(ctx,s,person.id))return reject('NOT_FOUND',404);
  }
  if(c.type==='deposit'||c.type==='take'){
    if(!c.lines.length)return reject('EMPTY_SELECTION',422);
    if(s.kind!=='CHEST'&&!ctx.manager)return reject('FORBIDDEN',403);
    const [from,to]=c.type==='deposit'?[bag,holder(s)]:[holder(s),bag];
    await offered(ctx,from,c.lines);
    for(const l of c.lines)await transferHeld(ctx,from,to,l.itemId,l.version,l.quantity);
    return {id:s.id};
  }
  if(s.kind!=='MERCHANT')return reject('NOT_A_MERCHANT',422);
  const buying=c.type==='purchase',from=buying?holder(s):bag,to=buying?bag:holder(s);
  await offered(ctx,from,[c.line]);
  const item=(await listHeld(ctx,from)).find(i=>i.id===c.line.itemId)!;
  const price=item.spec.price;
  const pin = item.spec.rulesPin;
  if (!price || !pin || !compatibleItemPins(person).some(candidate => equalRulesPins(candidate, pin)))
    return reject('PRICE_UNAVAILABLE');
  const cost=price.amount*c.line.quantity;
  const balance=(Object.hasOwn(s.treasury,price.currency)?s.treasury[price.currency]!:0)+(buying?cost:-cost);
  if(!Number.isSafeInteger(balance)||balance<0)return reject('MERCHANT_FUNDS');
  await changeCurrency(ctx,person,price.currency,buying?-cost:cost);
  await transferHeld(ctx,from,to,item.id,c.line.version,c.line.quantity);
  await ctx.tx.execute(sql`UPDATE item_exchange_sites SET treasury=${JSON.stringify({...s.treasury,[price.currency]:balance})}::jsonb WHERE id=${s.id}`);
  return {id:s.id};
}
