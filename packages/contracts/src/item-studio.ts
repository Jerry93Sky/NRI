import { z } from 'zod';
import { characterFieldIdSchema, characterPackagePinSchema } from '@nri/contracts/characters';
import type { RulesetDefinition } from '@nri/contracts/rules';

const id = characterFieldIdSchema.refine(v => !['constructor','prototype'].includes(v));
const label = z.string().trim().min(1).max(80);
const keyLabel = z.strictObject({id, label});
const whole = z.int().min(0).max(1_000_000);
const positive = whole.min(1);
const signed = z.int().min(-1_000_000).max(1_000_000);
const distinct = (ids: string[]) => ids.length === new Set(ids).size;
export const itemPolicySchema = z.strictObject({
  categories:z.array(keyLabel).min(1).max(24),
  slots:z.array(keyLabel).max(16),
  properties:z.array(keyLabel.extend({min:signed,max:signed}).refine(v=>v.min<=v.max)).max(16),
  currencies:z.array(id).max(8), allowWeight:z.boolean(),
}).refine(p=>[p.categories,p.slots,p.properties].every(xs=>distinct(xs.map(x=>x.id)))&&distinct(p.currencies));
export type ItemPolicy = z.infer<typeof itemPolicySchema>;
export const itemArtIds = ['lantern','cordial','sextant','seal','satchel','chimes'] as const;
export type ItemArt = typeof itemArtIds[number];
export const itemActionSchema=z.strictObject({
  id,label,resourceId:id.nullable(),resourceDelta:signed,resourceProperty:id.optional(),chargeCost:whole,consume:whole,
  requiresEquipped:z.boolean(),requiredState:id.nullable(),addState:id.nullable(),removeState:id.nullable(),
}).refine(a=>a.resourceId!==null||a.resourceDelta===0)
  .refine(a=>!a.addState||a.addState!==a.removeState);
export const itemDocumentSchema=z.strictObject({
  title:label,description:z.string().max(2000),art:z.enum(itemArtIds),
  image:z.string().max(170000).regex(/^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/).nullable(),
  category:id,tags:z.array(label).max(12),folder:z.string().trim().max(80),
  rulesPin:characterPackagePinSchema.nullable(),properties:z.record(id,signed),
  stackable:z.boolean(),defaultQuantity:positive,slots:z.array(id).max(16),equippedStates:z.array(id).max(16).refine(distinct).optional(),
  modifiers:z.array(z.strictObject({fieldId:id,amount:signed,stack:z.enum(['sum','highest'])})).max(16),
  actions:z.array(itemActionSchema).max(12),maxCharges:positive.nullable(),maxDurability:positive.nullable(),
  containerCapacity:positive.nullable(),weightCapacity:positive.nullable(),weight:whole.nullable(),
  price:z.strictObject({currency:id,amount:whole}).nullable(),
}).refine(d=>Object.keys(d.properties).length<=16 && distinct(d.slots) && distinct(d.actions.map(a=>a.id))
  && distinct(d.modifiers.map(m=>m.fieldId)) && (d.stackable || d.defaultQuantity===1)
  && (!d.stackable || (d.slots.length===0 && !d.maxCharges && !d.maxDurability && !d.containerCapacity && !d.weightCapacity))
  && (!d.weightCapacity || !!d.containerCapacity));
export type ItemDocument = z.infer<typeof itemDocumentSchema>;
export type ItemAction = z.infer<typeof itemActionSchema>;
export type ItemRecord = {id:string;revision:number;document:ItemDocument;archived:boolean;favorite:boolean;published:number[]};
export function blankItem(title:string):ItemDocument {
  return {title,description:'',art:'seal',image:null,category:'keepsake',tags:[],folder:'',rulesPin:null,properties:{},
    stackable:false,defaultQuantity:1,slots:[],modifiers:[],actions:[],maxCharges:null,maxDurability:null,
    containerCapacity:null,weightCapacity:null,weight:null,price:null};
}
export function itemArtUrl(item:Pick<ItemDocument,'art'|'image'>):string {
  return item.image ?? '/everdoor/items/'+item.art+'.webp';
}
export function validateItemPolicy(d:ItemDocument, rules: RulesetDefinition|null):boolean {
  const p=rules?.itemPolicy;
  if (!p || !rules) return !d.rulesPin && !Object.keys(d.properties).length && !d.slots.length
    && !d.modifiers.length && !d.equippedStates?.length && !d.actions.length && !d.price && d.weight===null && d.weightCapacity===null;
  const fields=rules.forms.flatMap(f=>f.fields).filter(f=>f.read!=='manager');
  const state=(key:string|null)=>!key||rules.states.some(s=>s.id===key&&s.read!=='manager');
  const resource=(key:string)=>fields.some(f=>f.id===key&&f.kind==='resource'&&f.edit==='owner');
  return p.categories.some(c=>c.id===d.category)
    && d.slots.every(s=>p.slots.some(c=>c.id===s))
    && (p.allowWeight || (d.weight===null && d.weightCapacity===null))
    && (!d.price || (p.currencies.includes(d.price.currency) && resource(d.price.currency)))
    && Object.entries(d.properties).every(([key,v])=>p.properties.some(f=>f.id===key&&f.min<=v&&v<=f.max))
    && (!d.modifiers.length||!!d.slots.length)
    && (!d.equippedStates?.length || (!!d.slots.length && d.equippedStates.every(state)))
    && d.modifiers.every(m=>fields.some(f=>f.id===m.fieldId && (f.kind==='attribute'||f.kind==='skill'||(f.kind==='custom'&&f.valueType==='integer'))))
    && d.actions.every(a=>(!a.requiresEquipped||!!d.slots.length)
      && (!a.resourceId || resource(a.resourceId)) && (!a.resourceProperty || (!!a.resourceId && Object.hasOwn(d.properties,a.resourceProperty))) && a.chargeCost<=(d.maxCharges??0)
      && state(a.requiredState) && state(a.addState) && state(a.removeState));
}
