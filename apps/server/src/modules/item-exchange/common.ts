import { and,eq,isNull,sql,type SQL } from 'drizzle-orm';
import type { ExchangeLine, ExchangeLot,OfferedLot } from '@nri/contracts/item-exchange';
import type { InventoryItem } from '@nri/contracts/inventory';
import {characters} from '../../db/schema.js';
import {getCharacter,type CampaignContext} from '../characters/persistence.js';
import {RulesFault,publishedPackage} from '../rulesets/packages.js';
import {listHeld,type Holder} from '../inventory/service.js';

export const reject=(code:string,status=409):never=>{throw new RulesFault(status,code);};
export function manager(ctx:CampaignContext){if(!ctx.manager)reject('FORBIDDEN',403);}
export async function rows<T>(ctx:CampaignContext,statement:SQL):Promise<T[]>{
  return (await ctx.tx.execute(statement)).rows as T[];
}
export const characterHolder=(id:string):Holder=>({kind:'CHARACTER',id});
export async function controlled(ctx:CampaignContext,id:string){
  const character=await getCharacter(ctx,id);
  if(character.archivedAt)reject('CHARACTER_ARCHIVED');
  return character;
}
export async function participants(ctx:CampaignContext){
  return ctx.tx.select({id:characters.id,name:characters.name}).from(characters).where(and(eq(characters.campaignId,ctx.campaignId),isNull(characters.archivedAt),ctx.manager?undefined:eq(characters.ownerUserId,ctx.userId))).orderBy(characters.name,characters.id);
}
export function lot(item:InventoryItem):ExchangeLot{
  return {id:item.id,version:item.version,name:item.spec.title,art:item.spec.art,quantity:item.quantity,price:item.spec.price};
}
export async function offered(ctx:CampaignContext,holder:Holder,lines:ExchangeLine[]):Promise<OfferedLot[]>{
  const items=await listHeld(ctx,holder);
  return lines.map(line=>{
    const item=items.find(i=>i.id===line.itemId);
    if(!item||item.version!==line.version||item.quantity<line.quantity||item.parentId||item.equippedSlot)throw new RulesFault(409,'ITEM_CHANGED');
    if(items.some(i=>i.parentId===item.id))throw new RulesFault(409,'EMPTY_CONTAINER_FIRST');
    return {...line,name:item.spec.title};
  });
}
export async function wallet(ctx:CampaignContext,c:Awaited<ReturnType<typeof controlled>>){
  if(c.formatVersion!==2)return {};
  const definition=await publishedPackage(ctx.tx,c);
  return Object.fromEntries((definition.itemPolicy?.currencies??[]).flatMap(id=>
    definition.forms.find(f=>f.id===c.formId)?.fields.some(f=>f.id===id&&f.kind==='resource'&&f.read!=='manager')&&typeof c.values[id]==='number'?[[id,c.values[id] as number]]:[]));
}
export async function changeCurrency(ctx:CampaignContext,c:Awaited<ReturnType<typeof controlled>>,currency:string,delta:number){
  const value=(await wallet(ctx,c))[currency];
  if(typeof value!=='number'||!Number.isSafeInteger(delta))return reject('CURRENCY_UNAVAILABLE');
  const definition=await publishedPackage(ctx.tx,c);
  const field=definition.forms.find(f=>f.id===c.formId)?.fields.find(f=>f.id===currency&&f.kind==='resource');
  const next=value+delta;
  if(!field||field.kind!=='resource'||!Number.isSafeInteger(next)||next<Math.max(0,field.min)||next>field.max)return reject('CURRENCY_LIMIT');
  const saved=await ctx.tx.update(characters).set({values:{...c.values,[currency]:next},revision:c.revision+1,updatedAt:new Date()}).where(and(eq(characters.campaignId,ctx.campaignId),eq(characters.id,c.id),eq(characters.revision,c.revision))).returning({id:characters.id});
  if(!saved.length)reject('REVISION_CONFLICT');
}
export async function visibleContacts(ctx:CampaignContext){
  return rows<{id:string;name:string}>(ctx,sql`SELECT c.id,c.name FROM item_exchange_contacts t JOIN characters c ON c.id=t.character_id AND c.owner_user_id=t.owner_id JOIN campaign_memberships m ON m.campaign_id=c.campaign_id AND m.user_id=c.owner_user_id WHERE c.campaign_id=${ctx.campaignId} AND c.archived_at IS NULL ORDER BY c.name,c.id`);
}
