import {randomUUID} from 'node:crypto';
import {sql} from 'drizzle-orm';
import {inventoryLimits,type InventoryItem} from '@nri/contracts/inventory';
import type {ItemDocument} from '@nri/contracts/item-studio';
import type {CampaignContext} from '../characters/persistence.js';
import {getPublishedItemForGrant} from '../item-studio/service.js';
import {checkInventory,descendants,pileAllowed,reject} from './graph.js';

export type Holder={kind:'CHARACTER'|'CHEST'|'MERCHANT';id:string};
export const characterHolder=(id:string):Holder=>({kind:'CHARACTER',id});

export async function listHeld(ctx:CampaignContext,holder:Holder):Promise<InventoryItem[]> {
  const result=await ctx.tx.execute<InventoryItem>(sql`
    SELECT i.id,i.definition_id AS "definitionId",i.definition_revision AS "definitionRevision", i.origin_id AS "originId",
       i.quantity,i.version,i.equipped_slot AS "equippedSlot",i.parent_id AS "parentId",i.charges,i.durability,i.properties,
       r.document || '{"folder":""}'::jsonb AS spec
      FROM item_instances i JOIN item_revisions r ON r.definition_id=i.definition_id AND r.revision=i.definition_revision
      WHERE i.campaign_id=${ctx.campaignId} AND i.holder_kind=${holder.kind} AND i.holder_id=${holder.id}
      ORDER BY i.created_at,i.id LIMIT ${inventoryLimits.entries+1}`);
  if(result.rows.length>inventoryLimits.entries) reject('INVENTORY_FULL');
  return result.rows;
}

export function heldItem(items:InventoryItem[],id:string,version:number) {
  const item=items.find(i=>i.id===id);
  if(!item) reject('ITEM_NOT_FOUND',404);
  if(item.version!==version) reject('REVISION_CONFLICT');
  return item;
}

export async function recordItem(ctx:CampaignContext,action:string,item:InventoryItem,quantity:number,from:Holder|null,to:Holder|null) {
  await ctx.tx.execute(sql`INSERT INTO item_transactions(campaign_id,actor_id,action,instance_id,origin_id,quantity,source_kind,source_id,destination_kind,destination_id)
    VALUES (${ctx.campaignId},${ctx.userId},${action},${item.id},${item.originId},${quantity},${from?.kind??null},${from?.id??null},${to?.kind??null},${to?.id??null})`);
}

export async function insertItem(ctx:CampaignContext,holder:Holder,i:InventoryItem) {
  await ctx.tx.execute(sql`INSERT INTO item_instances(id,campaign_id,holder_kind,holder_id,definition_id,definition_revision,quantity,parent_id,charges,durability,properties,origin_id)
    VALUES(${i.id},${ctx.campaignId},${holder.kind},${holder.id},${i.definitionId},${i.definitionRevision},${i.quantity},${i.parentId},
    ${i.charges},${i.durability},${JSON.stringify(i.properties)}::jsonb,${i.originId})`);
}

function assertQuantity(quantity:number) {
  if(!Number.isInteger(quantity)||quantity<1||quantity>inventoryLimits.quantity) reject('INVALID_QUANTITY',422);
}

function newItem(spec:ItemDocument,definitionId:string,revision:number,quantity:number):InventoryItem {
  const id=randomUUID();
  return {id,originId:id,spec,definitionId,definitionRevision:revision,quantity,version:1,parentId:null,equippedSlot:null,
    charges:spec.maxCharges,durability:spec.maxDurability,properties:{...spec.properties}};
}

/** For callers that already authorized both the campaign operation and its destination. */
export async function grantHeld(ctx:CampaignContext,to:Holder,definitionId:string,revision:number,quantity:number,options?:{archivedRelease:true}) {
  assertQuantity(quantity);
  if(!ctx.manager) reject('FORBIDDEN',403);
  const spec=await getPublishedItemForGrant(ctx.tx,ctx.userId,definitionId,revision,{...options&&{publishedRelease:true},campaignId:ctx.campaignId});
  if(quantity!==1 && !pileAllowed(spec)) reject('ITEM_NOT_STACKABLE',422);
  const item=newItem(spec,definitionId,revision,quantity);
  checkInventory([...(await listHeld(ctx,to)),item]);
  await insertItem(ctx,to,item);
  await recordItem(ctx,'grant',item,quantity,null,to);
  return item.id;
}

export async function setQuantity(ctx:CampaignContext,item:InventoryItem,quantity:number) {
  assertQuantity(quantity);
  await ctx.tx.execute(sql`UPDATE item_instances SET quantity=${quantity},version=version+1 WHERE campaign_id=${ctx.campaignId} AND id=${item.id}`);
}

export async function setSlot(ctx:CampaignContext,id:string,slot:string|null) {
  await ctx.tx.execute(sql`UPDATE item_instances SET equipped_slot=${slot},version=version+1 WHERE campaign_id=${ctx.campaignId} AND id=${id}`);
}

export async function removeItem(ctx:CampaignContext,id:string) {
  await ctx.tx.execute(sql`DELETE FROM item_instances WHERE campaign_id=${ctx.campaignId} AND id=${id}`);
}

export function ancestorIds(items:InventoryItem[],parents:Array<string|null>) {
  const byId=new Map(items.map(item=>[item.id,item])),ancestors=new Set<string>();
  for(let id of parents) {
    while(id&&!ancestors.has(id)) {
      ancestors.add(id);
      id=byId.get(id)?.parentId??null;
    }
  }
  return ancestors;
}

/** A trade quotes a whole container at one version, including changes to its descendants. */
export async function changedContents(ctx:CampaignContext,ancestors:Set<string>) {
  if(!ancestors.size) return;
  const ids=sql.join([...ancestors].map(id=>sql`${id}::uuid`),sql`,`);
  await ctx.tx.execute(sql`UPDATE item_instances SET version=version+1 WHERE campaign_id=${ctx.campaignId} AND id IN (${ids})`);
}

/** Both holders must already be authorized under a write campaignScope. Unpack equipment before offering it. */
export async function transferHeld(ctx:CampaignContext,from:Holder,to:Holder,id:string,expectedVersion:number,quantity:number) {
  assertQuantity(quantity);
  if(from.id===to.id && from.kind===to.kind) reject('SAME_INVENTORY',422);
  const src=await listHeld(ctx,from),dst=await listHeld(ctx,to),item=heldItem(src,id,expectedVersion);
  if(item.quantity<quantity || item.equippedSlot) reject('ITEM_UNAVAILABLE');
  await changedContents(ctx,ancestorIds(src,[item.parentId]));
  if(quantity!==item.quantity) {
    if(!pileAllowed(item.spec)) reject('ITEM_NOT_STACKABLE');
    const copy={...item,id:randomUUID(),parentId:null,quantity,version:1};
    checkInventory([...dst,copy]);
    await setQuantity(ctx,item,item.quantity-quantity);
    await insertItem(ctx,to,copy);
    await recordItem(ctx,'transfer',copy,quantity,from,to);
    return copy.id;
  }
  const moving=descendants(src,item);
  checkInventory([...dst,...moving.map(i=>i.id===id?{...i,parentId:null}:i)]);
  // One update also advances descendant versions, invalidating stale offers and commands.
  const ids=sql.join(moving.map(i=>sql`${i.id}::uuid`),sql`,`);
  await ctx.tx.execute(sql`UPDATE item_instances SET holder_kind=${to.kind},holder_id=${to.id},
    parent_id=CASE WHEN id=${id} THEN NULL ELSE parent_id END,version=version+1
    WHERE campaign_id=${ctx.campaignId} AND id IN (${ids})`);
  for(const moved of moving) await recordItem(ctx,'transfer',moved,moved.quantity,from,to);
  return id;
}
