import type {RulesetDefinition} from '@nri/contracts/rules';
import type {ItemPolicy} from '@nri/contracts/item-studio';
import {nextId,type T} from './rulesUi';

export function ItemPolicyEditor({def,onChange,t}:{def:RulesetDefinition;onChange:(d:RulesetDefinition)=>void;t:T}) {
  const policy=def.itemPolicy;
  const set=(p:ItemPolicy)=>onChange({...def,itemPolicy:p});
  if(!policy)return <button onClick={()=>set({categories:[{id:'keepsake',label:t('Keepsake','Сюжетный предмет')}],
    slots:[],properties:[],currencies:[],allowWeight:false})}>{t('Enable item rules','Включить правила предметов')}</button>;
  const resources=def.forms.flatMap(f=>f.fields).filter(f=>f.kind==='resource'&&f.read!=='manager'&&f.edit==='owner');
  const uniqueResources=resources.filter((r,i)=>resources.findIndex(f=>f.id===r.id)===i);
  return <div className="rules-form-grid">
    {(['categories','slots','properties'] as const).map(kind=>{
      const section={categories:t('Item types','Типы предметов'),slots:t('Equipment slots','Слоты экипировки'),properties:t('Numeric properties','Числовые свойства')}[kind];
      const change=(index:number,patch:{label?:string;min?:number;max?:number})=>{
        set({...policy,[kind]:policy[kind].map((r,i)=>i===index?{...r,...patch}:r)});
      };
      return <fieldset key={kind}><legend>{section}</legend>
        {policy[kind].map((r,i)=><div className="rules-actions" key={r.id}>
          <label>{t('Name','Название')} <input maxLength={80} value={r.label} onChange={e=>change(i,{label:e.target.value})}/></label>
          {'min' in r&&<><label>{t('Minimum','Минимум')} <input type="number" value={r.min} onChange={e=>change(i,{min:Number(e.target.value)})}/></label>
            <label>{t('Maximum','Максимум')} <input type="number" value={r.max} onChange={e=>change(i,{max:Number(e.target.value)})}/></label></>}
          <button type="button" disabled={kind==='categories'&&policy.categories.length===1} onClick={()=>set({...policy,[kind]:policy[kind].filter((_,j)=>i!==j)})}>{t('Remove','Убрать')}</button>
        </div>)}
        <button type="button" disabled={policy[kind].length>=(kind==='categories'?24:16)} onClick={()=>{
          const id=nextId({slots:'slot',properties:'property',categories:'type'}[kind],policy[kind]);
          const row={id,label:t('New','Новый')+' '+(policy[kind].length+1),...(kind==='properties'?{min:0,max:10}:{})};
          set({...policy,[kind]:[...policy[kind],row]});
        }}>{t('Add','Добавить')} · {section}</button>
      </fieldset>;
    })}
    <fieldset><legend>{t('Currencies','Валюты')}</legend>
      {!uniqueResources.length&&<p>{t('Add an owner-editable resource to a form to use it as currency.','Добавьте в форму ресурс с правом изменения владельцем, чтобы использовать его как валюту.')}</p>}
      {uniqueResources.map(f=><label key={f.id}><input type="checkbox" checked={policy.currencies.includes(f.id)} onChange={e=>set({...policy,
        currencies:e.target.checked?[...policy.currencies,f.id]:policy.currencies.filter(id=>id!==f.id)})}/>{f.label}</label>)}
    </fieldset>
    <label><input type="checkbox" checked={policy.allowWeight} onChange={e=>set({...policy,allowWeight:e.target.checked})}/>{t('Track item weight','Учитывать вес предметов')}</label>
  </div>;
}
