import {sql} from 'drizzle-orm';
import type { ExchangeCommand,ExchangeDeal,OfferedLot } from '@nri/contracts/item-exchange';
import type { CampaignContext } from '../characters/persistence.js';
import {transferHeld} from '../inventory/service.js';
import {characterHolder,controlled,offered,reject,rows,visibleContacts} from './common.js';

type TradeRow={id:string;campaign_id:string;a:string;b:string;owner_a:string;owner_b:string;name_a:string;name_b:string;
  offer_a:OfferedLot[];offer_b:OfferedLot[];accepted_a:boolean;accepted_b:boolean;state:ExchangeDeal['state'];version:number;updated_at:string|Date};
type TradeCommand=Extract<ExchangeCommand,{type:'contact'|'offer'|'edit'|'confirm'|'cancel'}>;
function view(t:TradeRow):ExchangeDeal{
  return {id:t.id,version:t.version,a:{id:t.a,name:t.name_a},b:{id:t.b,name:t.name_b},offerA:t.offer_a,offerB:t.offer_b,
    acceptedA:t.accepted_a,acceptedB:t.accepted_b,state:t.state,updatedAt:new Date(t.updated_at).toISOString()};
}
export async function visibleTrades(ctx:CampaignContext,characterId:string){
  const character=await controlled(ctx,characterId);
  const items=await rows<TradeRow>(ctx,sql`SELECT * FROM item_exchange_trades WHERE campaign_id=${ctx.campaignId} AND
    ((a=${characterId} AND owner_a=${character.ownerUserId}) OR (b=${characterId} AND owner_b=${character.ownerUserId}))
    ORDER BY (state='OPEN') DESC,updated_at DESC,id LIMIT 100`);
  return items.map(view);
}
export async function tradeCommand(ctx:CampaignContext,c:TradeCommand){
  const person=await controlled(ctx,c.characterId);
  if(person.ownerUserId!==ctx.userId)return reject('FORBIDDEN',403);
  if(c.type==='contact'){
    if(c.listed){
      await ctx.tx.execute(sql`INSERT INTO item_exchange_contacts(character_id,owner_id) VALUES(${person.id},${ctx.userId})
        ON CONFLICT(character_id) DO UPDATE SET owner_id=excluded.owner_id`);
    }else{
      await ctx.tx.execute(sql`DELETE FROM item_exchange_contacts WHERE character_id=${person.id}`);
      await ctx.tx.execute(sql`UPDATE item_exchange_trades SET state='CANCELLED',version=version+1,updated_at=now()
        WHERE campaign_id=${ctx.campaignId} AND state='OPEN' AND (a=${person.id} OR b=${person.id})`);
    }
    return {id:person.id};
  }
  if(c.type==='offer'){
    if(!c.lines.length)return reject('EMPTY_SELECTION',422);
    const allowed=(await visibleContacts(ctx)).some(p=>p.id===c.recipientId);
    if(!allowed)return reject('NOT_FOUND',404);
    const [target]=await rows<{id:string;name:string;owner_user_id:string}>(ctx,sql`SELECT id,name,owner_user_id FROM characters
      WHERE campaign_id=${ctx.campaignId} AND id=${c.recipientId} AND archived_at IS NULL FOR SHARE`);
    if(!target||target.owner_user_id===ctx.userId)return reject('INVALID_RECIPIENT',422);
    const pending=await rows<{id:string}>(ctx,sql`SELECT id FROM item_exchange_trades WHERE campaign_id=${ctx.campaignId} AND state='OPEN' AND (a=${person.id} OR b=${person.id} OR a=${target.id} OR b=${target.id}) LIMIT 32`);
    if(pending.length>=32)return reject('TRADE_LIMIT');
    const offer=await offered(ctx,characterHolder(person.id),c.lines);
    const [trade]=await rows<{id:string}>(ctx,sql`INSERT INTO item_exchange_trades(campaign_id,a,b,owner_a,owner_b,name_a,name_b,offer_a)
      VALUES(${ctx.campaignId},${person.id},${target.id},${ctx.userId},${target.owner_user_id},${person.name},${target.name},${JSON.stringify(offer)}::jsonb) RETURNING id`);
    return {id:trade!.id};
  }
  const [trade]=await rows<TradeRow>(ctx,sql`SELECT * FROM item_exchange_trades WHERE campaign_id=${ctx.campaignId} AND id=${c.tradeId} AND
    ((a=${person.id} AND owner_a=${ctx.userId}) OR (b=${person.id} AND owner_b=${ctx.userId})) FOR UPDATE`);
  if(!trade)return reject('NOT_FOUND',404);
  if(trade.version!==c.version||trade.state!=='OPEN')return reject('TRADE_CHANGED');
  const sideA=trade.a===person.id;
  if(c.type==='cancel'){
    await ctx.tx.execute(sql`UPDATE item_exchange_trades SET state='CANCELLED',version=version+1,updated_at=now() WHERE id=${trade.id}`);
    return {id:trade.id};
  }
  const now=await rows<{id:string}>(ctx,sql`SELECT c.id FROM characters c JOIN campaign_memberships m ON m.campaign_id=c.campaign_id AND m.user_id=c.owner_user_id
    WHERE c.campaign_id=${ctx.campaignId} AND c.archived_at IS NULL AND ((c.id=${trade.a} AND c.owner_user_id=${trade.owner_a}) OR (c.id=${trade.b} AND c.owner_user_id=${trade.owner_b})) ORDER BY c.id FOR SHARE OF c,m`);
  if(now.length!==2)return reject('PARTICIPANT_UNAVAILABLE');
  if(c.type==='edit'){
    const next=await offered(ctx,characterHolder(person.id),c.lines);
    await ctx.tx.execute(sql`UPDATE item_exchange_trades SET ${sideA?sql`offer_a`:sql`offer_b`}=${JSON.stringify(next)}::jsonb,
      accepted_a=false,accepted_b=false,version=version+1,updated_at=now() WHERE id=${trade.id}`);
    return {id:trade.id};
  }
  if(sideA?trade.accepted_a:trade.accepted_b)return reject('ALREADY_CONFIRMED');
  if(!trade.offer_a.length&&!trade.offer_b.length)return reject('EMPTY_SELECTION',422);
  const a=characterHolder(trade.a),b=characterHolder(trade.b);
  await offered(ctx,a,trade.offer_a);await offered(ctx,b,trade.offer_b);
  const complete=sideA?trade.accepted_b:trade.accepted_a;
  if(complete){
    for(const l of trade.offer_a)await transferHeld(ctx,a,b,l.itemId,l.version,l.quantity);
    for(const l of trade.offer_b)await transferHeld(ctx,b,a,l.itemId,l.version,l.quantity);
  }
  await ctx.tx.execute(sql`UPDATE item_exchange_trades SET ${sideA?sql`accepted_a`:sql`accepted_b`}=true,state=${complete?'COMPLETED':'OPEN'},version=version+1,updated_at=now() WHERE id=${trade.id}`);
  return {id:trade.id};
}
