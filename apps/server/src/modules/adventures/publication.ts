import { sql } from 'drizzle-orm';
import { isDeepStrictEqual } from 'node:util';
import { adventureDocumentSchema, type AdventureDocument, type AdventurePin } from '@nri/contracts/adventures';
import type { Material } from '@nri/contracts/master-studio';
import type { Transaction } from '../../security/commandAccess.js';
import { assertSelectablePin, CharacterRequestError } from '../characters/persistence.js';
import { RulesFault } from '../rulesets/packages.js';
import {getPublishedItemForGrant} from '../item-studio/service.js';
import { readMasterMaterial } from '../master-studio/service.js';

export function adventureFault(statusCode:number,code:string):never {throw Object.assign(new Error(code),{statusCode,code});}

export async function collectAdventureMaterials(tx:Transaction,ownerId:string,document:AdventureDocument) {
  const materials=new Map<string,Material>();
  const pending:AdventurePin[]=document.nodes.flatMap(node=>node.materials);
  const maps=new Map<string,number>();
  let rulesPin=document.rulesPin;
  let bytes=0,stockLines=0;
  while(pending.length){
    const pin=pending.pop()!;
    const seen=materials.get(pin.id);
    if(seen){
      if(seen.revision!==pin.revision) adventureFault(422,'MATERIAL_VERSION_CONFLICT');
      continue;
    }
    const material=await readMasterMaterial(tx,ownerId,pin.id,pin.revision);
    if(!material || material.archived) adventureFault(422,'MATERIAL_UNAVAILABLE');
    materials.set(pin.id,material);
    bytes+=Buffer.byteLength(JSON.stringify(material));
    if(materials.size>256 || bytes>8*1024*1024) adventureFault(413,'ADVENTURE_LIMIT');
    pending.push(...material.links,...material.placements.flatMap(p=>p.npc?[p.npc]:[]));
    for(const entry of material.loot?.stock??[]){
      if(++stockLines>96)adventureFault(422,'ADVENTURE_LOOT_LIMIT');
      const spec=await getPublishedItemForGrant(tx,ownerId,entry.definitionId,entry.revision);
      if(!spec.stackable&&entry.quantity!==1)adventureFault(422,'INVALID_QUANTITY');
      if(spec.rulesPin){
        if(rulesPin&&!isDeepStrictEqual(rulesPin,spec.rulesPin))adventureFault(422,'RULES_CONFLICT');
        rulesPin=spec.rulesPin;
      }
    }
    const characterRules=material.characterSnapshot?.pin;
    if(characterRules){
      if(rulesPin&&!isDeepStrictEqual(rulesPin,characterRules)) adventureFault(422,'RULES_CONFLICT');
      rulesPin=characterRules;
    }
    for(const map of material.mapPins){
      if(maps.has(map.id)){
        if(maps.get(map.id)!==map.revision) adventureFault(422,'MAP_VERSION_CONFLICT');
        continue;
      }
      const result=await tx.execute(sql`select r.revision from map_revisions r
        join map_projects p on p.id=r.project_id
        where p.owner_id=${ownerId} and p.id=${map.id} and r.revision=${map.revision}`);
      if(!result.rows.length) adventureFault(422,'MAP_UNAVAILABLE');
      maps.set(map.id,map.revision);
    }
  }
  if(rulesPin){
    try{await assertSelectablePin(tx,ownerId,rulesPin);}
    catch(error){if(error instanceof RulesFault || error instanceof CharacterRequestError) adventureFault(422,'RULES_UNAVAILABLE');throw error;}
  }
  return {materials:[...materials.values()],rulesPin};
}

export async function readOwnedRelease(tx:Transaction,ownerId:string,adventureId:string,revision:number) {
  const result=await tx.execute(sql`select v.id,v.materials,v.rules_pin as "rulesPin",r.document
    from adventure_publications v join adventure_projects p on p.id=v.adventure_id
    join adventure_revisions r on r.adventure_id=p.id and r.revision=v.revision
    where p.owner_id=${ownerId} and p.id=${adventureId} and v.revision=${revision} for share of p`);
  const row=result.rows[0]; if(!row)return null;
  const document=adventureDocumentSchema.parse(row.document);
  document.rulesPin=(row.rulesPin??null) as AdventureDocument['rulesPin'];
  return {id:String(row.id),adventureId,revision,document,materials:row.materials as Material[]};
}
