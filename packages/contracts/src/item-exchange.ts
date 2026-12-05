import { z } from 'zod';

const id = z.uuid();
const revision = z.number().int().positive().max(2147483647);
const count = z.number().int().positive().max(1000000);
const name = z.string().trim().min(1).max(80);
const siteKind = z.enum(['CHEST','MERCHANT']);
const access = z.enum(['CLOSED','PARTY','GRANTED']);
const line = z.strictObject({ itemId:id, version:revision, quantity:count });
const lines = z.array(line).max(24).refine(xs => new Set(xs.map(x=>x.itemId)).size === xs.length);
const placement = {sceneId:id,objectId:id.optional(),name,kind:siteKind};
export const exchangeQuery = z.strictObject({ sceneId:id.optional(),objectId:id.optional(),characterId:id.optional() });
export const exchangeCommand = z.discriminatedUnion('type',[
  z.strictObject({type:z.literal('place'),...placement}),
  z.strictObject({type:z.literal('access'),siteId:id,version:revision,access,characterIds:z.array(id).max(100),reach:z.number().int().min(1).max(32)}),
  z.strictObject({type:z.literal('stock'),siteId:id,definitionId:id,revision,quantity:count}),
  z.strictObject({type:z.literal('deposit'),siteId:id,characterId:id,lines}),
  z.strictObject({type:z.literal('take'),siteId:id,characterId:id,lines}),
  z.strictObject({type:z.literal('drop'),sceneId:id,characterId:id,lines}),
  z.strictObject({type:z.literal('purchase'),siteId:id,characterId:id,line}),
  z.strictObject({type:z.literal('sell'),siteId:id,characterId:id,line}),
  z.strictObject({type:z.literal('contact'),characterId:id,listed:z.boolean()}),
  z.strictObject({type:z.literal('offer'),characterId:id,recipientId:id,lines}),
  z.strictObject({type:z.literal('edit'),tradeId:id,characterId:id,version:revision,lines}),
  z.strictObject({type:z.literal('confirm'),tradeId:id,characterId:id,version:revision}),
  z.strictObject({type:z.literal('cancel'),tradeId:id,characterId:id,version:revision}),
]);
export type ExchangeCommand=z.infer<typeof exchangeCommand>;
export type ExchangeLine=z.infer<typeof line>;
export type ExchangeQuery=z.infer<typeof exchangeQuery>;
export type SiteKind=z.infer<typeof siteKind>;
export type SiteAccess=z.infer<typeof access>;
const price=z.object({currency:z.string(),amount:z.number().int().nonnegative()});
const lot=z.object({id,version:revision,name,art:z.enum(['lantern','cordial','sextant','seal','satchel','chimes']),quantity:count,price:price.nullable()});
export type ExchangeLot=z.infer<typeof lot>;
const person=z.object({id,name:z.string()});
const offerLine=line.extend({name:z.string()});
export type OfferedLot=z.infer<typeof offerLine>;
const site=z.object({id,version:revision,objectId:id,name,kind:siteKind,access,reach:z.number(),characterIds:z.array(id),contents:z.array(lot),available:z.boolean(),treasury:z.record(z.string(),z.number()).optional()});
export type ExchangeSite=z.infer<typeof site>;
const deal=z.object({id,version:revision,a:person,b:person,offerA:z.array(offerLine),offerB:z.array(offerLine),acceptedA:z.boolean(),acceptedB:z.boolean(),state:z.enum(['OPEN','COMPLETED','CANCELLED']),updatedAt:z.string()});
export type ExchangeDeal=z.infer<typeof deal>;
export const exchangeState=z.object({controlled:z.array(person),contacts:z.array(person),listed:z.boolean(),mayOffer:z.boolean(),wallet:z.record(z.string(),z.number()),bag:z.array(lot),sites:z.array(site),trades:z.array(deal)});
export type ExchangeState=z.infer<typeof exchangeState>;
