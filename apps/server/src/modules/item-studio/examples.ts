import type { CharacterPackagePin } from '@nri/contracts/characters';
import { blankItem,type ItemAction,type ItemDocument,type ItemPolicy } from '@nri/contracts/item-studio';
import type { RulesetDefinition } from '@nri/contracts/rules';
import { officialVersions } from '../rulesets/packages.js';
export const editions=['ember','tide','glass'] as const;
export type Edition=typeof editions[number];
const settings={
  ember:{slug:'ember-guild',field:'resolve',resource:'embers',tool:'lantern'},
  tide:{slug:'tide-survey',field:'signal',resource:'charge',tool:'sextant'},
  glass:{slug:'glass-chorus',field:'rhythm',resource:'breath',tool:'chimes'},
} as const;
type PolicyView={pin:CharacterPackagePin;name:string;policy:ItemPolicy;fields:{id:string;label:string;kind:string}[];states:{id:string;label:string}[]};
export function policyView(pin:CharacterPackagePin,d:RulesetDefinition):PolicyView {
  const fields=d.forms.flatMap(f=>f.fields).filter(f=>f.read!=='manager');
  return {pin,name:d.name,policy:d.itemPolicy!,fields:fields.filter(f=>
    (f.kind==='resource'&&f.edit==='owner')||f.kind==='attribute'||f.kind==='skill'||(f.kind==='custom'&&f.valueType==='integer')
  ).map(f=>({id:f.id,label:f.label,kind:f.kind})),states:d.states.filter(s=>s.read!=='manager').map(s=>({id:s.id,label:s.label}))};
}
export function sampleEdition(key:Edition,ru:boolean) {
  const s=settings[key],official=officialVersions.find(v=>v.pin.packageId==='everdoor.'+s.slug+'-expedition')!;
  const policy=official.definition.itemPolicy!,folder=ru?'Огни переправы':'Lights of the crossing';
  const base=(name:string,description:string,art:ItemDocument['art'],category:string,amount:number):ItemDocument=>({
    ...blankItem(name),description,art,category,folder,rulesPin:official.pin,tags:[folder],
    price:{currency:policy.currencies[0]!,amount},weight:policy.allowWeight?1:null,
  });
  const action=(id:string,label:string):ItemAction=>({id,label,resourceId:null,resourceDelta:0,
    chargeCost:0,consume:0,requiresEquipped:false,requiredState:null,addState:null,removeState:null});
  const toolNames={ember:['Signal lantern','Сигнальный фонарь'],tide:['Tidefinder sextant','Приливный секстант'],glass:['Chorus chimes','Куранты хора']};
  const tool=base(toolNames[key][ru?1:0]!,ru?'Подайте сигнал спрятанной переправе.':'Use this instrument to signal the hidden crossing.',s.tool,'instrument',6);
  tool.slots=[policy.slots[0]!.id]; tool.modifiers=[{fieldId:s.field,amount:2,stack:'highest'}];
  tool.maxCharges=4;tool.maxDurability=8;
  tool.actions=[{...action('signal',ru?'Подать сигнал':'Send a signal'),chargeCost:1,requiresEquipped:true,addState:'focused'}];
  const cordial=base(ru?'Кордиал смотрителя':'Keeper’s cordial',ru?'Пряный настой возвращает силы после долгой вахты.':'A spiced infusion for recovering after the long watch.','cordial','supply',3);
  cordial.stackable=true;cordial.defaultQuantity=3;cordial.properties={potency:2};
  cordial.actions=[{...action('drink',ru?'Выпить':'Drink'),resourceId:s.resource,resourceProperty:'potency',consume:1}];
  const seal=base(ru?'Ключ перевозчика':'Ferryman’s key',ru?'Отпечаток красного воска совпадает с печатью в старом журнале.':'The red wax matches a seal in the harbour ledger.','seal','keepsake',1);
  const satchel=base(ru?'Сумка путника':'Wayfarer’s satchel',ru?'Промасленная ткань защищает находки от морской воды.':'Oiled canvas keeps finds dry at the waterline.','satchel','container',4);
  satchel.containerCapacity=12;satchel.weightCapacity=policy.allowWeight?18:null;
  return {key,...policyView(official.pin,official.definition),examples:[tool,cordial,seal,satchel]};
}
