import {useEffect,useState} from 'react';
import {api} from '../../services/api';
import type {MaterialDocument} from '@nri/contracts/master-studio';
import type {ItemRecord} from '@nri/contracts/item-studio';
type Loot=MaterialDocument['loot'];
export function PreparedLoot({value,change,t}:{value:Loot;change:(v:Loot)=>void;t:(ru:string,en:string)=>string}){
  const [rows,setRows]=useState<ItemRecord[]>([]),[pin,setPin]=useState(''),[quantity,setQuantity]=useState(1);
  const [error,setError]=useState(''),[open,setOpen]=useState(false),[name,setName]=useState('');
  useEffect(()=>{
    if(!open)return;const c=new AbortController();
    void api<{items:ItemRecord[]}>('/api/item-studio/definitions',{signal:c.signal}).then(d=>setRows(d.items)).catch(e=>{if(!c.signal.aborted)setError(e.message);});
    return()=>c.abort();
  },[open]);
  function remove(i:number){if(!value)return;const stock=value.stock.filter((_,n)=>n!==i);change(stock.length?{...value,stock}:undefined);}
  return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>{t('Добыча встречи','Encounter loot')}</summary>
    {error&&<p role="alert">{error}</p>}
    <label>{t('Название сундука','Chest name')}<input maxLength={120} value={value?.name??name} onChange={e=>{setName(e.target.value);if(value)change({...value,name:e.target.value});}}/></label>
    {value?.stock.map((s,i)=><div key={i}>{rows.find(r=>r.id===s.definitionId)?.document.title??s.definitionId} · r{s.revision} ×{s.quantity}
      <button type="button" onClick={()=>remove(i)}>{t('Убрать из сундука','Remove from chest')}</button></div>)}
    <select aria-label={t('Предмет для сундука','Item for chest')} value={pin} onChange={e=>setPin(e.target.value)}><option value="">—</option>
      {rows.filter(i=>!i.archived).flatMap(i=>i.published.map(r=><option key={i.id+'/'+r} value={i.id+'/'+r}>{i.document.title} · r{r}</option>))}</select>
    <input type="number" min={1} max={1000} aria-label={t('Количество в сундуке','Chest stack quantity')} value={quantity||''} onChange={e=>setQuantity(e.target.valueAsNumber||0)}/>
    <button type="button" disabled={!pin||quantity<1||quantity>1000||!Number.isInteger(quantity)||(value?.stock.length??0)>=16}
      onClick={()=>{const [definitionId,rev]=pin.split('/');if(definitionId)change({name:value?.name||name.trim()||t('Сундук','Chest'),stock:[...(value?.stock??[]),{definitionId,revision:Number(rev),quantity}]});}}>{t('Добавить в добычу','Add to loot')}</button>
  </details>;
}
