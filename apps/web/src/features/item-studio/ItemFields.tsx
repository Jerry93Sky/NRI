import type {ItemDocument,ItemAction,ItemPolicy} from '@nri/contracts/item-studio';
import type {CharacterPackagePin} from '@nri/contracts/characters';
import type {T} from '../rules/rulesUi';
import {nextId} from '../rules/rulesUi';

export type PolicyView={name:string;pin:CharacterPackagePin;policy:ItemPolicy;fields:{id:string;label:string;kind:string}[];states:{id:string;label:string}[]};
type Props={doc:ItemDocument;view:PolicyView|undefined;change:(patch:Partial<ItemDocument>)=>void;t:T};
export function ItemMechanics({doc,view,change,t}:Props) {
  const num=(key:'maxCharges'|'maxDurability'|'containerCapacity'|'weightCapacity'|'weight',label:string,min:number)=><label>{label}
    <input type="number" min={min} max="1000000" placeholder="—" value={doc[key]??''}
      onChange={e=>change({[key]:e.target.value===''?null:Number(e.target.value)})}/></label>;
  return <div className="is-fields">
    <label className="is-inline"><input type="checkbox" checked={doc.stackable} onChange={e=>{
      if(e.target.checked)change({stackable:true,slots:[],equippedStates:[],modifiers:[],actions:doc.actions.map(a=>({...a,requiresEquipped:false,chargeCost:0})),maxCharges:null,maxDurability:null,containerCapacity:null,weightCapacity:null});
      else change({stackable:false,defaultQuantity:1});
    }}/>{t('Stackable','Складывается в стопку')}</label>
    {doc.stackable&&<label>{t('Starting quantity','Начальное количество')}<input type="number" min="1" max="1000000" value={doc.defaultQuantity} onChange={e=>change({defaultQuantity:Number(e.target.value)})}/></label>}
    {!doc.stackable&&<div className="is-pair">{num('maxCharges',t('Maximum charges','Запас зарядов'),1)}{num('maxDurability',t('Durability','Прочность'),1)}
      {num('containerCapacity',t('Container capacity in units','Вместимость в единицах'),1)}
      {view?.policy.allowWeight&&doc.containerCapacity!==null&&num('weightCapacity',t('Container weight limit','Предельный вес содержимого'),1)}</div>}
    {view?.policy.allowWeight&&num('weight',t('Unit weight','Вес единицы'),0)}
    {!!view?.policy.currencies.length&&<div className="is-pair">
      <label>{t('Currency','Валюта')}<select value={doc.price?.currency??''} onChange={e=>change({price:e.target.value?{currency:e.target.value,amount:doc.price?.amount??1}:null})}>
        <option value="">—</option>{view.policy.currencies.map(c=><option key={c} value={c}>{view.fields.find(f=>f.id===c)?.label??c}</option>)}</select></label>
      {doc.price&&<label>{t('Unit price','Цена единицы')}<input type="number" min="0" max="1000000" value={doc.price.amount}
        onChange={e=>change({price:{...doc.price!,amount:Number(e.target.value)}})}/></label>}
    </div>}
    {!!view?.policy.properties.length&&<fieldset><legend>{t('System properties','Свойства системы')}</legend>
      {view.policy.properties.map(f=><label key={f.id}>{f.label}<input type="number" min={f.min} max={f.max} placeholder="—" value={doc.properties[f.id]??''}
        onChange={e=>{const props={...doc.properties};if(e.target.value==='')delete props[f.id];else props[f.id]=Number(e.target.value);change({properties:props});}}/></label>)}
    </fieldset>}
    {!doc.stackable&&!!view?.policy.slots.length&&<fieldset><legend>{t('Compatible equipment slots','Совместимые слоты')}</legend>
      {view.policy.slots.map(s=><label className="is-inline" key={s.id}><input type="checkbox" checked={doc.slots.includes(s.id)}
        onChange={e=>{const slots=e.target.checked?[...doc.slots,s.id]:doc.slots.filter(v=>v!==s.id);
          change({slots,...(!slots.length?{modifiers:[],equippedStates:[],actions:doc.actions.map(a=>({...a,requiresEquipped:false}))}:{})});}}/>{s.label}</label>)}
    </fieldset>}
    {!!doc.slots.length&&view&&<fieldset><legend>{t('Equipped modifiers','Эффекты экипировки')}</legend>
      {view.states.map(s=><label className="is-inline" key={s.id}><input type="checkbox" checked={doc.equippedStates?.includes(s.id)??false}
        onChange={e=>change({equippedStates:e.target.checked?[...(doc.equippedStates??[]),s.id]:(doc.equippedStates??[]).filter(id=>id!==s.id)})}/>
        {t('While equipped','Пока экипировано')} · {s.label}</label>)}
      {doc.modifiers.map((m,i)=><div className="is-subcard" key={m.fieldId}>
        <strong>{view.fields.find(f=>f.id===m.fieldId)?.label??m.fieldId}</strong>
        <div className="is-pair"><label>{t('Bonus','Изменение')}<input type="number" value={m.amount} min="-1000000" max="1000000"
          onChange={e=>change({modifiers:doc.modifiers.map((x,j)=>i===j?{...x,amount:Number(e.target.value)}:x)})}/></label>
          <label>{t('Stacking','Суммирование')}<select value={m.stack} onChange={e=>change({modifiers:doc.modifiers.map((x,j)=>i===j?{...x,stack:e.target.value as 'sum'|'highest'}:x)})}>
            <option value="sum">{t('Add','Сумма')}</option><option value="highest">{t('Highest','Максимум')}</option></select></label></div>
        <button onClick={()=>change({modifiers:doc.modifiers.filter((_,j)=>i!==j)})}>{t('Remove modifier','Убрать модификатор')}</button>
      </div>)}
      <label>{t('Add modifier','Добавить модификатор')}<select value="" onChange={e=>{if(e.target.value)change({modifiers:[...doc.modifiers,{fieldId:e.target.value,amount:1,stack:'sum'}]});}}>
        <option value="">{t('Choose a field','Выберите поле')}</option>{view.fields.filter(f=>f.kind!=='resource'&&!doc.modifiers.some(m=>m.fieldId===f.id)).map(f=><option key={f.id} value={f.id}>{f.label}</option>)}
      </select></label>
    </fieldset>}
  </div>;
}

export function ItemActions({doc,view,change,t}:Props){
  if(!view)return <p>{t('Choose a rules edition in Details to add game actions.','Выберите издание правил в разделе «Описание», чтобы добавить игровые действия.')}</p>;
  const edit=(id:string,patch:Partial<ItemAction>)=>change({actions:doc.actions.map(a=>a.id===id?{...a,...patch}:a)});
  return <div className="is-fields">{doc.actions.map(a=><fieldset key={a.id}><legend>{a.label}</legend>
    <label>{t('Action name','Название действия')}<input value={a.label} maxLength={80} onChange={e=>edit(a.id,{label:e.target.value})}/></label>
    <div className="is-pair"><label>{t('Character resource','Ресурс персонажа')}<select value={a.resourceId??''} onChange={e=>edit(a.id,{resourceId:e.target.value||null,...(!e.target.value?{resourceDelta:0,resourceProperty:undefined}:{})})}>
      <option value="">—</option>{view.fields.filter(f=>f.kind==='resource').map(f=><option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
      {a.resourceId&&<label>{t('Resource change','Изменение ресурса')}<input type="number" min="-1000000" max="1000000" value={a.resourceDelta} onChange={e=>edit(a.id,{resourceDelta:Number(e.target.value)})}/></label>}</div>
    {a.resourceId&&!!Object.keys(doc.properties).length&&<label>{t('Add item property to change','Прибавить свойство предмета')}<select value={a.resourceProperty??''} onChange={e=>edit(a.id,{resourceProperty:e.target.value||undefined})}>
      <option value="">—</option>{view.policy.properties.filter(f=>Object.hasOwn(doc.properties,f.id)).map(f=><option key={f.id} value={f.id}>{f.label}</option>)}</select></label>}
    <div className="is-pair">{doc.maxCharges!==null&&<label>{t('Charges per use','Зарядов на действие')}<input type="number" min="0" max={doc.maxCharges} value={a.chargeCost} onChange={e=>edit(a.id,{chargeCost:Number(e.target.value)})}/></label>}
      <label>{t('Units consumed','Расход единиц')}<input type="number" min="0" max="1000000" value={a.consume} onChange={e=>edit(a.id,{consume:Number(e.target.value)})}/></label></div>
    {doc.slots.length>0&&<label className="is-inline"><input type="checkbox" checked={a.requiresEquipped} onChange={e=>edit(a.id,{requiresEquipped:e.target.checked})}/>{t('Requires equipped item','Требует экипировки')}</label>}
    {(['requiredState','addState','removeState'] as const).map(key=><label key={key}>{{requiredState:t('Required state','Условие состояния'),addState:t('Apply state','Наложить состояние'),removeState:t('Remove state','Снять состояние')}[key]}
      <select value={a[key]??''} onChange={e=>edit(a.id,{[key]:e.target.value||null})}><option value="">—</option>{view.states.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label>)}
    <button onClick={()=>change({actions:doc.actions.filter(x=>x.id!==a.id)})}>{t('Remove action','Убрать действие')}</button>
  </fieldset>)}
  <button disabled={doc.actions.length>=12} onClick={()=>change({actions:[...doc.actions,{id:nextId('use',doc.actions),label:t('Use item','Использовать предмет'),
    resourceId:null,resourceDelta:0,chargeCost:0,consume:0,requiresEquipped:false,requiredState:null,addState:null,removeState:null}]})}>{t('Add action','Добавить действие')}</button></div>;
}
