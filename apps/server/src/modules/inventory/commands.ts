import {randomUUID} from 'node:crypto';
import {and,desc,eq,sql} from 'drizzle-orm';
import {inventoryLimits,type InventoryCommand,type InventoryItem,type InventoryJournalEntry,type InventoryView} from '@nri/contracts/inventory';
import { validateItemPolicy, type ItemAction } from '@nri/contracts/item-studio';
import {evaluateRuleFields,type RulesetDefinition,type RuleValues} from '@nri/contracts/rules';
import {auditEvents,characters,ruleCharacterStates} from '../../db/schema.js';
import {getCharacter,mutate,type CampaignContext} from '../characters/persistence.js';
import {publishedPackage,ruleForm,visibleValues} from '../rulesets/packages.js';
import { compatibleItemPins, equalRulesPins } from '../rulesets/dndVersionCompatibility.js';
import {applyModifiers} from './effective.js';
import {checkInventory,compatible,pileAllowed,reject} from './graph.js';
import {ancestorIds,changedContents,characterHolder,grantHeld,heldItem,insertItem,listHeld,recordItem,removeItem,setQuantity,setSlot} from './service.js';

type Character=typeof characters.$inferSelect;
type Data={character:Character;rules:RulesetDefinition|null;states:string[];items:InventoryItem[]};

async function read(ctx:CampaignContext,id:string):Promise<Data> {
  const character=await getCharacter(ctx,id);
  const items=await listHeld(ctx,characterHolder(id));
  const rules=character.formatVersion===2?await publishedPackage(ctx.tx,character):null;
  const [record]=await ctx.tx.select().from(ruleCharacterStates).where(eq(ruleCharacterStates.characterId,id));
  return {character,items,rules,states:record?.states??[]};
}

function sameRules(item: InventoryItem, { character, rules }: Data) {
  const pin = item.spec.rulesPin;
  if (!pin) return false;
  return equalRulesPins(character, pin) ||
    (compatibleItemPins(character).some(candidate => equalRulesPins(candidate, pin)) && validateItemPolicy(item.spec, rules));
}

function equippedStates(d:Data) {
  return new Set([...d.states,...d.items.filter(i=>i.equippedSlot&&sameRules(i,d)).flatMap(i=>i.spec.equippedStates??[])]);
}

function allowedAction(d:Data,item:InventoryItem,a:ItemAction,states:Set<string>) {
  if(!sameRules(item,d)||!d.rules||d.character.archivedAt||a.requiresEquipped&&!item.equippedSlot
    ||a.chargeCost>(item.charges??0)||a.consume>item.quantity||a.requiredState&&!states.has(a.requiredState)
    ||a.consume===item.quantity&&d.items.some(i=>i.parentId===item.id)) return false;
  if(!a.resourceId) return true;
  const f=ruleForm(d.rules,d.character.formId).fields.find(f=>f.id===a.resourceId);
  if(!f||f.kind!=='resource'||f.read==='manager'||f.edit!=='owner') return false;
  const value=d.character.values[f.id];
  if(typeof value!=='number') return false;
  const effective=value+resourceDelta(item,a);
  return Number.isSafeInteger(effective)&&effective>=f.min&&effective<=f.max;
}

function resourceDelta(item:InventoryItem,a:ItemAction) {
  return a.resourceDelta+(a.resourceProperty?(item.properties[a.resourceProperty]??item.spec.properties[a.resourceProperty]??NaN):0);
}

async function view(ctx:CampaignContext,d:Data):Promise<InventoryView> {
  let effectiveValues:Record<string,number>={},effectiveLabels:Record<string,string>={};
  if(d.rules) {
    const form=ruleForm(d.rules,d.character.formId);
    const modifiers=d.items.filter(i=>i.equippedSlot&&sameRules(i,d)).flatMap(i=>i.spec.modifiers);
    const values=applyModifiers(d.character.values,form,modifiers);
    const derived=evaluateRuleFields(d.rules,form.id,values);
    if(!derived.ok) reject('INVALID_CHARACTER_STATE',422);
    for(const [id,value] of Object.entries(visibleValues({...values,...derived.value},form,ctx.manager))) {
      if(typeof value==='number') effectiveValues[id]=value;
    }
    effectiveLabels=Object.fromEntries(form.fields.filter(f=>Object.hasOwn(effectiveValues,f.id)).map(f=>[f.id,f.label]));
  }
  const states=equippedStates(d);
  const rows=await ctx.tx.select({id:auditEvents.id,createdAt:auditEvents.createdAt,detail:auditEvents.detail})
    .from(auditEvents).where(and(eq(auditEvents.campaignId,ctx.campaignId),
      eq(auditEvents.targetId,d.character.id),eq(auditEvents.action,'item.action.executed')))
    .orderBy(desc(auditEvents.createdAt),desc(auditEvents.id)).limit(50);
  const entries=rows.flatMap(row=>{
    const stored=JSON.parse(row.detail) as {ownerAtExecution:string|null;definitionId:string;revision:number;actionId:string;
      resourceDelta:number;chargesSpent:number;consumed:number};
    return ctx.manager||stored.ownerAtExecution===ctx.userId?[{...stored,id:row.id,createdAt:row.createdAt.toISOString()}]:[];
  });
  const journal:InventoryJournalEntry[]=[];
  if(entries.length) {
    const pairs=sql.join(entries.map(e=>sql`(${e.definitionId}::uuid,${e.revision}::int)`),sql`,`);
    const revisions=await ctx.tx.execute<{id:string;revision:number;title:string;actions:ItemAction[]}>(sql`
      SELECT definition_id AS id,revision,document->>'title' AS title,document->'actions' AS actions FROM item_revisions
      WHERE (definition_id,revision) IN (${pairs})`);
    const definitions=new Map(revisions.rows.map(r=>[r.id+'/'+r.revision,r]));
    for(const entry of entries) {
      const def=definitions.get(entry.definitionId+'/'+entry.revision),a=def?.actions.find(a=>a.id===entry.actionId);
      if(def&&a) journal.push({id:entry.id,createdAt:entry.createdAt,itemTitle:def.title,actionLabel:a.label,resourceId:a.resourceId,
        resourceDelta:entry.resourceDelta,consumed:entry.consumed,chargesSpent:entry.chargesSpent});
    }
  }
  return {items:d.items,effectiveValues,effectiveLabels,slots:d.rules?.itemPolicy?.slots.map(s=>s.id)??[],
    availableActionIds:Object.fromEntries(d.items.map(i=>[i.id,i.spec.actions.filter(a=>allowedAction(d,i,a,states)).map(a=>a.id)])),journal};
}

export async function readInventory(ctx:CampaignContext,id:string) { return view(ctx,await read(ctx,id)); }

async function advance(ctx:CampaignContext,c:Character,values?:RuleValues) {
  const updated=await ctx.tx.update(characters).set({...(values&&{values}),revision:c.revision+1,updatedAt:new Date()})
    .where(and(eq(characters.id,c.id),eq(characters.revision,c.revision),eq(characters.campaignId,ctx.campaignId))).returning({id:characters.id});
  if(!updated.length) reject('REVISION_CONFLICT');
}

async function use(ctx:CampaignContext,d:Data,item:InventoryItem,actionId:string) {
  const action=item.spec.actions.find(a=>a.id===actionId);
  if(!action||!allowedAction(d,item,action,equippedStates(d))) reject('ITEM_ACTION_UNAVAILABLE');
  const values={...d.character.values},states=new Set(d.states);
  if(action.resourceId) values[action.resourceId]=Number(values[action.resourceId])+resourceDelta(item,action);
  if(action.removeState) states.delete(action.removeState);
  if(action.addState) states.add(action.addState);
  if(!d.rules||!evaluateRuleFields(d.rules,d.character.formId,values).ok) reject('INVALID_CHARACTER_STATE',422);
  await advance(ctx,d.character,values);
  if(action.removeState||action.addState) await ctx.tx.insert(ruleCharacterStates).values({characterId:d.character.id,states:[...states]})
    .onConflictDoUpdate({target:ruleCharacterStates.characterId,set:{states:[...states]}});
  if(action.consume===item.quantity) await removeItem(ctx,item.id);
  else await ctx.tx.execute(sql`UPDATE item_instances SET charges=charges-${action.chargeCost},
      quantity=quantity-${action.consume},version=version+1 WHERE campaign_id=${ctx.campaignId} AND id=${item.id}`);
  const detail={ownerAtExecution:d.character.ownerUserId,definitionId:item.definitionId,revision:item.definitionRevision,
    actionId:action.id,resourceDelta:resourceDelta(item,action),chargesSpent:action.chargeCost,consumed:action.consume};
  await ctx.tx.insert(auditEvents).values({campaignId:ctx.campaignId,actorId:ctx.userId,
    action:'item.action.executed',targetId:d.character.id,detail:JSON.stringify(detail)});
}

export async function inventoryCommand(ctx:CampaignContext,id:string,key:string,input:InventoryCommand) {
  const d=await read(ctx,id),holder=characterHolder(id);
  if(d.character.archivedAt) reject('CHARACTER_ARCHIVED');
  if((input.kind==='grant'||input.kind==='delete'||input.kind==='adjust')&&!ctx.manager) reject('FORBIDDEN',403);
  return mutate(ctx,key,'inventory.'+input.kind,{characterId:id,...input},200,async()=>{
    if(input.kind==='grant') await grantHeld(ctx,holder,input.definitionId,input.revision,input.quantity);
    else if(input.kind==='move') {
      const selected=new Set(input.items.map(i=>i.id));
      if(selected.size!==input.items.length) reject('DUPLICATE_ITEM',422);
      const moving=input.items.map(i=>heldItem(d.items,i.id,i.expectedVersion));
      const oldParents=ancestorIds(d.items,moving.map(i=>i.parentId));
      if(moving.some(i=>i.equippedSlot||oldParents.has(i.id))) reject('ITEM_UNAVAILABLE');
      checkInventory(d.items.map(i=>selected.has(i.id)?{...i,parentId:input.parentId}:i));
      for(const item of moving) {
        await ctx.tx.execute(sql`UPDATE item_instances SET parent_id=${input.parentId},version=version+1 WHERE campaign_id=${ctx.campaignId} AND id=${item.id}`);
        await recordItem(ctx,'move',item,item.quantity,holder,holder);
      }
      await changedContents(ctx,new Set([...oldParents,...ancestorIds(d.items,[input.parentId])]));
    } else {
      const item=heldItem(d.items,input.id,input.expectedVersion);
      switch(input.kind) {
        case 'split': {
          if(!pileAllowed(item.spec)||input.quantity>=item.quantity||item.equippedSlot) reject('CANNOT_SPLIT');
          const clone={...item,id:randomUUID(),quantity:input.quantity,version:1};
          checkInventory([...d.items.map(i=>i.id===item.id?{...i,quantity:i.quantity-input.quantity}:i),clone]);
          await setQuantity(ctx,item,item.quantity-input.quantity);
          await insertItem(ctx,holder,clone);
          await recordItem(ctx,'split',clone,clone.quantity,holder,holder);
          break;
        }
        case 'merge': {
          const target=heldItem(d.items,input.targetId,input.targetVersion);
          if(!compatible(item,target)||item.quantity+target.quantity>inventoryLimits.quantity) reject('INCOMPATIBLE_STACKS');
          await setQuantity(ctx,target,target.quantity+item.quantity);
          await removeItem(ctx,item.id);
          break;
        }
        case 'equip': {
          const form=d.rules&&ruleForm(d.rules,d.character.formId);
          if(!sameRules(item,d)||!form||!d.rules?.itemPolicy?.slots.some(s=>s.id===input.slot)
            ||!item.spec.slots.includes(input.slot)||item.parentId||item.quantity!==1
            ||item.spec.modifiers.some(m=>!form.fields.some(f=>f.id===m.fieldId&&f.read!=='manager'&&f.kind!=='derived'&&'min' in f))) reject('INCOMPATIBLE_SLOT',422);
          const prior=d.items.find(i=>i.equippedSlot===input.slot);
          if(prior?.id===item.id) reject('ALREADY_EQUIPPED');
          if(prior?.id!==input.replace?.id || prior?.version!==input.replace?.expectedVersion) reject('SLOT_OCCUPIED');
          if(prior) {await setSlot(ctx,prior.id,null);await recordItem(ctx,'unequip',prior,1,holder,holder);}
          await setSlot(ctx,item.id,input.slot);
          await advance(ctx,d.character);
          break;
        }
        case 'unequip':
          if(!item.equippedSlot) reject('NOT_EQUIPPED');
          await setSlot(ctx,item.id,null);await advance(ctx,d.character);break;
        case 'adjust': {
          if(Object.entries(input.properties??{}).some(([key,value])=>!d.rules?.itemPolicy?.properties.some(f=>f.id===key&&value>=f.min&&value<=f.max)
            || !Object.hasOwn(item.spec.properties,key)) || !sameRules(item,d)&&input.properties) reject('INVALID_ITEM_PROPERTIES',422);
          if(input.durability!==undefined&&(item.spec.maxDurability===null||input.durability>item.spec.maxDurability)) reject('INVALID_DURABILITY',422);
          if(input.charges!==undefined&&(item.spec.maxCharges===null||input.charges>item.spec.maxCharges)) reject('INVALID_CHARGES',422);
          await ctx.tx.execute(sql`UPDATE item_instances SET properties=${JSON.stringify({...item.properties,...input.properties})}::jsonb,
            charges=${input.charges??item.charges},durability=${input.durability??item.durability},version=version+1
            WHERE campaign_id=${ctx.campaignId} AND id=${item.id}`);
          break;
        }
        case 'delete':
          if(d.items.some(i=>i.parentId===item.id)) reject('CONTAINER_NOT_EMPTY');
          if(item.equippedSlot) await advance(ctx,d.character);
          await removeItem(ctx,item.id);break;
        case 'use': await use(ctx,d,item,input.actionId);break;
      }
      await changedContents(ctx,ancestorIds(d.items,[item.parentId]));
      if(input.kind!=='split') await recordItem(ctx,input.kind,item,input.kind==='use'?1:item.quantity,holder,input.kind==='delete'?null:holder);
    }
    return {id,data:await readInventory(ctx,id)};
  },()=>readInventory(ctx,id));
}
