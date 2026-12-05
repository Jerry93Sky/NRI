import {describe,it,expect} from 'vitest';
import {compileRuleset,builtInRulesets} from '@nri/contracts/rules';
import {blankItem,itemDocumentSchema,validateItemPolicy,type ItemDocument} from '@nri/contracts/item-studio';

describe('item publication rules',()=>{
  const rules=builtInRulesets().find(d=>d.name==='Beacon Wardens')!;
  const doc:ItemDocument={...blankItem('Ward lamp'),category:'instrument',slots:['hand'],properties:{potency:2},
    rulesPin:{packageId:rules.packageId,version:rules.version,formatVersion:2,semanticsVersion:2,digest:'a'.repeat(64)},
    modifiers:[{fieldId:'resolve',amount:1,stack:'highest'}],equippedStates:['focused']};
  it('retains the original package and permits an owner-accessible expedition modifier',()=>{
    expect(builtInRulesets().find(d=>d.name==='Ember Guild')?.itemPolicy).toBeUndefined();
    expect(compileRuleset(rules).ok).toBe(true);
    expect(itemDocumentSchema.parse(doc)).toEqual(doc);
    expect(validateItemPolicy(doc,rules)).toBe(true);
  });
  it('requires declared slots, currencies, fields, states and bounded property references',()=>{
    for(const patch of [{slots:['missing']},{price:{currency:'embers',amount:5}},{properties:{potency:11}},
      {equippedStates:['unpublished']},{modifiers:[{fieldId:'missing',amount:1,stack:'sum' as const}]}]){
      expect(validateItemPolicy({...doc,...patch},rules)).toBe(false);
    }
    expect(validateItemPolicy(doc,null)).toBe(false);
    expect(itemDocumentSchema.safeParse({...doc,stackable:true}).success).toBe(false);
    expect(compileRuleset({...rules,itemPolicy:{...rules.itemPolicy,currencies:['missing']}}).ok).toBe(false);
  });
});
