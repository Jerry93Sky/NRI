import {sql} from 'drizzle-orm';
import type {ItemDocument} from '@nri/contracts/item-studio';
import type {RuleForm,RuleValues} from '@nri/contracts/rules';
import { compatibleItemPins } from '../rulesets/dndVersionCompatibility.js';
import type { PinColumns } from '../rulesets/packages.js';
import type {Transaction} from '../../security/commandAccess.js';
import { dndEditionForPackage, hasExpandedDndRules } from '@nri/contracts/dnd';

type Modifier=ItemDocument['modifiers'][number];

function offsets(modifiers:Modifier[]) {
  const totals=new Map<string,{sum:number;highest:number|null}>();
  for(const mod of modifiers) {
    const total=totals.get(mod.fieldId)??{sum:0,highest:null};
    if(mod.stack==='sum') total.sum+=mod.amount;
    else total.highest=total.highest===null?mod.amount:Math.max(total.highest,mod.amount);
    totals.set(mod.fieldId,total);
  }
  return totals;
}

export function applyModifiers(base:RuleValues,form:RuleForm,modifiers:Modifier[]):RuleValues {
  if(!modifiers.length) return base;
  const totals=offsets(modifiers),values={...base};
  for(const field of form.fields) {
    const mod=totals.get(field.id),value=base[field.id];
    if(!mod || typeof value!=='number' || !('min' in field) || field.kind==='derived' || field.read==='manager') continue;
    values[field.id]=Math.max(field.min,Math.min(field.max,value+mod.sum+(mod.highest??0)));
  }
  return values;
}

/** Query only mechanical fields for Rules Engine execution; the character sheet keeps its editable base. */
export async function equippedEffects(tx:Transaction,row:RuleCharacter, includeConcentration = false) {
  // The fog sight path uses gear only. Playing a sheet or resolving an attack also reads the active spell source.
  const ward = includeConcentration ? sql`
    UNION ALL SELECT '[{"fieldId":"armour-bonus","amount":2,"stack":"sum"}]'::jsonb, NULL, NULL
      FROM dnd_concentration c JOIN rule_runs cast_run ON cast_run.id=c.activation_id
      WHERE c.character_id=${row.id} AND cast_run.campaign_id=${row.campaignId} AND cast_run.character_id=${row.id}
        AND c.spell_id='shield-of-faith' AND cast_run.record->>'concentrationTarget'='self'` : sql``;
  const pins = compatibleItemPins(row);
  const allowed = sql.join(pins.map(pin => sql`${JSON.stringify(pin)}::jsonb`), sql`, `);
  const {rows}=await tx.execute<{mods:Modifier[];states:string[]|null;mainHandTags:string[]|null}>(sql`
    SELECT r.document->'modifiers' AS mods,r.document->'equippedStates' AS states,
      CASE WHEN i.equipped_slot='main-hand' AND r.document->>'category'='weapon' THEN r.document->'tags' END AS "mainHandTags"
      FROM item_instances i JOIN item_revisions r ON r.definition_id=i.definition_id AND r.revision=i.definition_revision
      WHERE i.campaign_id=${row.campaignId} AND i.holder_kind='CHARACTER' AND i.holder_id=${row.id}
        AND i.equipped_slot IS NOT NULL AND r.document->'rulesPin' IN (${allowed})
      ${ward}`);
  return {modifiers:rows.flatMap(r=>r.mods),states:rows.flatMap(r=>r.states??[]),
    mainHandTags:rows.flatMap(r=>r.mainHandTags??[])};
}

type RuleCharacter = PinColumns & { id: string; campaignId: string };

export function activeRuleEffects(tx: Transaction, row: RuleCharacter) {
  return equippedEffects(tx, row, hasExpandedDndRules(row.version) && Boolean(dndEditionForPackage(row)));
}

export async function effectiveRuleValues(tx: Transaction, row: RuleCharacter & { values: RuleValues }, form: RuleForm) {
  return applyModifiers(row.values, form, (await activeRuleEffects(tx, row)).modifiers);
}

/** Strip transient bonuses before persisting a rules action's result. Saturated unchanged scores keep their original base. */
export function baseAfterAction(base:RuleValues,before:RuleValues,after:RuleValues,modifiers:Modifier[],form:RuleForm) {
  const changes={...base},totals=offsets(modifiers);
  for(const [id,value] of Object.entries(after)) {
    if(value===before[id]) continue;
    const mod=totals.get(id);
    changes[id]=typeof value==='number'&&mod ? value-mod.sum-(mod.highest??0) : value;
  }
  const projected=applyModifiers(changes,form,modifiers);
  if(Object.keys(after).some(key=>after[key]!==projected[key])) return null;
  return changes;
}
