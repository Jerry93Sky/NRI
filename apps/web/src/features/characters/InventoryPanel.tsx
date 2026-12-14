import { paint, symbol } from './actionArt';
import shield from '../tabletop/regalia/shield.svg';
import armour from '../tabletop/regalia/armour.svg';
import {useEffect,useRef,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {itemArtUrl,type ItemRecord} from '@nri/contracts/item-studio';
import type {InventoryCommand,InventoryItem,InventoryView} from '@nri/contracts/inventory';
import {api} from '../../services/api';
import {characterMessage,russian} from './characterCopy';
import {dndEquipmentText,dndOptionName,isOfficialDnd} from './dndPresentationCopy';
import './inventory.css';

type Props={campaignId:string;characterId:string;manager:boolean;equipment?:boolean;packageId?:string;onChange?:()=>void};
const refOf=(item:InventoryItem)=>({id:item.id,expectedVersion:item.version});

function PackArt({spec}:Pick<InventoryItem,'spec'>) {
  // Retain authored images. The starter kit otherwise uses the generic wax seal.
  if (!spec.image && spec.art==='seal' && isOfficialDnd(spec.rulesPin?.packageId)) {
    const tag=spec.tags.find(t=>t.startsWith('dnd-weapon-'));
    if (tag) return <i className="ed-item-art" aria-hidden="true" style={paint(symbol(tag,0))}/>;
    if (spec.category==='armour') {
      return <img alt="" src={spec.slots.includes('off-hand') ? shield : armour}/>;
    }
  }
  return <img alt="" src={itemArtUrl(spec)}/>;
}

export function InventoryPanel({campaignId,characterId,manager,equipment=false,packageId,onChange}:Props){
  const ru=useTranslation().i18n.language.startsWith('ru');
  const t=(r:string,e:string)=>ru?r:e;
  const dnd=ru&&isOfficialDnd(packageId);
  const systemName=(id:string,label=id)=>dndOptionName(id,label,dnd);
  const itemText=(item:InventoryItem)=>dndEquipmentText(item.spec.title,item.spec.description,ru&&isOfficialDnd(item.spec.rulesPin?.packageId));
  const path='/api/campaigns/'+campaignId+'/characters/'+characterId+'/inventory';
  const [view,setView]=useState<InventoryView|null>(null),[catalog,setCatalog]=useState<ItemRecord[]>([]);
  const [query,setQuery]=useState(''),[category,setCategory]=useState(''),[order,setOrder]=useState('name'),[cards,setCards]=useState(true);
  const [selected,setSelected]=useState<string[]>([]),[detail,setDetail]=useState(''),[parent,setParent]=useState('');
  const [slot,setSlot]=useState(''),[qty,setQty]=useState(1),[grant,setGrant]=useState(''),[merge,setMerge]=useState('');
  const [error,setError]=useState(''),[waiting,setWaiting]=useState(false),[uncertain,setUncertain]=useState<InventoryCommand|null>(null);
  const [tick,refresh]=useState(0),[confirmDelete,setConfirmDelete]=useState('');
  const generation=useRef(0),busy=useRef(false),mounted=useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;generation.current++;};},[]);
  useEffect(()=>{
    const controller=new AbortController();
    async function read(){
      if(busy.current)return;
      const sequence=++generation.current;
      try {
        const next=await api<InventoryView>(path,{signal:controller.signal});
        if(!controller.signal.aborted&&sequence===generation.current)setView(next);
      }catch(e){if(!controller.signal.aborted&&sequence===generation.current){setError((e as Error).message);setView(null);}}
    }
    void read();
    const timer=setInterval(()=>{if(!document.hidden)void read();},5000);
    window.addEventListener('focus',read);window.addEventListener('nri-inventory-changed',read);
    return()=>{controller.abort();clearInterval(timer);window.removeEventListener('focus',read);window.removeEventListener('nri-inventory-changed',read);};
  },[path,tick]);
  useEffect(()=>{
    if(!manager)return;
    const c=new AbortController();
    void api<{items:ItemRecord[]}>('/api/item-studio/definitions',{signal:c.signal}).then(d=>setCatalog(d.items.filter(i=>!i.archived&&i.published.length)))
      .catch(e=>{if(!c.signal.aborted)setError(e.message);});return()=>c.abort();
  },[manager,path,tick]);
  async function send(command:InventoryCommand){
    if(busy.current)return;
    busy.current=true;generation.current++;setWaiting(true);setError('');setConfirmDelete('');
    try{
      const data=await api<InventoryView>(path,{method:'POST',recoverable:true,body:JSON.stringify(command)});
      if(mounted.current){setView(data);setUncertain(null);setSelected([]);onChange?.();window.dispatchEvent(new Event('nri-inventory-changed'));}
    }catch(e){
      if(mounted.current){const reason=(e as Error).message;setError(reason);setUncertain(reason==='OUTCOME_UNKNOWN'?command:null);refresh(n=>n+1);}
    }finally{busy.current=false;if(mounted.current)setWaiting(false);}
  }
  const items=view?.items??[], chosen=items.find(i=>i.id===detail);
  const containers=items.filter(i=>i.spec.containerCapacity!==null),marked=items.filter(i=>selected.includes(i.id));
  const rows=items.filter(i=>(!equipment||i.equippedSlot)&&(!category||i.spec.category===category)&&
    (itemText(i).title+' '+i.spec.title+' '+i.spec.tags.join(' ')).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    .sort((a,b)=>order==='quantity'?b.quantity-a.quantity:itemText(a).title.localeCompare(itemText(b).title,ru?'ru':'en'));
  const allowed=chosen?.spec.slots.filter(s=>view?.slots.includes(s))??[];
  const activeSlot=allowed.includes(slot)?slot:allowed[0];
  const target=items.find(i=>i.id===merge);
  const frozen=waiting||Boolean(uncertain);
  const qtyInput=<label>{t('Количество','Quantity')}<input type="number" min={1} max={1000000} value={qty||''} onChange={e=>setQty(e.target.valueAsNumber||0)}/></label>;
  const move=(ids:string[],to:string|null)=>{
    const moving=items.filter(i=>ids.includes(i.id));if(moving.length&&!frozen)void send({kind:'move',items:moving.map(refOf),parentId:to});
  };
  function drop(event:React.DragEvent,to:string|null){event.preventDefault();const ids=event.dataTransfer.getData('application/x-everdoor-items').split(',');move(ids,to);}
  return <section className="item-pack" aria-label={equipment?t('Экипировка персонажа','Character equipment'):t('Инвентарь персонажа','Character inventory')}>
    {error&&<p role="alert">{ru?characterMessage(error,russian):error} <button type="button" onClick={()=>{if(uncertain)void send(uncertain);else{setError('');refresh(n=>n+1);}}}>{t('Повторить','Retry')}</button></p>}
    {!view&&!error&&<p role="status">{t('Открываем инвентарь…','Loading inventory…')}</p>}
    {view&&<>
      {equipment&&<div className="pack-slots">{view.slots.map(s=>{
        const item=items.find(i=>i.equippedSlot===s);return <div key={s}><small>{systemName(s)}</small>{item?<button type="button" onClick={()=>setDetail(item.id)}><PackArt spec={item.spec}/>{itemText(item).title}</button>:<span>{t('Свободно','Available')}</span>}</div>;
      })}{!view.slots.length&&<p>{t('У этой системы нет слотов экипировки.','This ruleset has no equipment slots.')}</p>}</div>}
      {equipment&&Object.keys(view.effectiveValues).length>0&&<details className="pack-attributes">
        <summary>{t('Все характеристики с учётом экипировки','All stats with equipment')}</summary>
        <dl className="pack-stats">{Object.entries(view.effectiveValues).map(([field,value])=><div key={field}><dt>{systemName(field,view.effectiveLabels[field])}</dt><dd>{value}</dd></div>)}</dl>
      </details>}
      <div className="pack-tools">
        <input type="search" aria-label={t('Поиск в инвентаре','Search inventory')} placeholder={t('Найти предмет','Find an item')} value={query} onChange={e=>setQuery(e.target.value)}/>
        <select aria-label={t('Тип предмета','Item category filter')} value={category} onChange={e=>setCategory(e.target.value)}><option value="">{t('Все типы','All types')}</option>{[...new Set(items.map(i=>i.spec.category))].map(s=><option key={s} value={s}>{systemName(s)}</option>)}</select>
        <select aria-label={t('Сортировка предметов','Sort inventory')} value={order} onChange={e=>setOrder(e.target.value)}><option value="name">{t('По названию','Name')}</option><option value="quantity">{t('По количеству','Quantity')}</option></select>
        <button type="button" onClick={()=>setCards(!cards)}>{cards?t('Список','List view'):t('Карточки','Card view')}</button>
      </div>
      {!rows.length&&<p className="muted">{t('Предметов в этом представлении нет.','No items in this view.')}</p>}
      <div className={cards?'pack-items cards':'pack-items list'}>{rows.map(i=><article key={i.id} className={detail===i.id?'active':''}
        draggable={!frozen} onDragStart={e=>e.dataTransfer.setData('application/x-everdoor-items',(selected.includes(i.id)?selected:[i.id]).join(','))}
        onDragOver={e=>{if(i.spec.containerCapacity)e.preventDefault();}} onDrop={e=>{if(i.spec.containerCapacity)drop(e,i.id);}}>
        <input type="checkbox" aria-label={t('Отметить ','Mark ')+itemText(i).title} checked={selected.includes(i.id)} onChange={e=>setSelected(s=>e.target.checked?[...s,i.id]:s.filter(id=>id!==i.id))}/>
        <button type="button" aria-pressed={i.id===detail} onClick={()=>{setDetail(i.id);setSlot('');setMerge('');setQty(1);setConfirmDelete('');}}>
          <PackArt spec={i.spec}/><span><strong>{itemText(i).title}</strong><small>{i.equippedSlot?systemName(i.equippedSlot):items.find(p=>p.id===i.parentId)?.spec.title??systemName(i.spec.category)}</small></span><b>×{i.quantity}</b>
        </button>
      </article>)}</div>
      {!equipment&&<div className="pack-drop" onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e,null)}>{t('Корень инвентаря','Inventory root')}</div>}
      {marked.length>0&&<fieldset disabled={frozen}><legend>{t('Переместить выбранные','Move selected')} · {marked.length}</legend><select aria-label={t('Контейнер назначения','Destination container')} value={parent} onChange={e=>setParent(e.target.value)}><option value="">{t('Корень инвентаря','Inventory root')}</option>{containers.filter(i=>!selected.includes(i.id)).map(i=><option key={i.id} value={i.id}>{i.spec.title}</option>)}</select><button type="button" onClick={()=>move(selected,parent||null)}>{t('Переместить','Move items')}</button></fieldset>}
      {chosen&&<fieldset className="pack-detail" disabled={frozen}><legend>{itemText(chosen).title}</legend><p>{itemText(chosen).description}</p>
        <small>{t('Версия определения','Definition revision')} {chosen.definitionRevision}</small>
        <dl className="pack-stats">{Object.entries(chosen.properties).map(([k,v])=><div key={k}><dt>{systemName(k)}</dt><dd>{v}</dd></div>)}
        {chosen.charges!==null&&<div><dt>{t('Заряды','Charges')}</dt><dd>{chosen.charges} / {chosen.spec.maxCharges}</dd></div>}
        {chosen.durability!==null&&<div><dt>{t('Прочность','Durability')}</dt><dd>{chosen.durability} / {chosen.spec.maxDurability}</dd></div>}</dl>
        {chosen.equippedSlot?<button type="button" onClick={()=>void send({kind:'unequip',...refOf(chosen)})}>{t('Снять','Unequip')}</button>:activeSlot&&<>
          <select aria-label={t('Слот экипировки','Equipment slot')} value={activeSlot} onChange={e=>setSlot(e.target.value)}>{allowed.map(s=><option key={s} value={s}>{systemName(s)}</option>)}</select>
          <button type="button" onClick={()=>{const old=items.find(i=>i.equippedSlot===activeSlot);void send({kind:'equip',...refOf(chosen),slot:activeSlot,...(old&&{replace:refOf(old)})});}}>{items.some(i=>i.equippedSlot===activeSlot)?t('Заменить экипировку','Replace equipped item'):t('Экипировать','Equip')}</button></>}
        {chosen.spec.actions.map(a=><button type="button" key={a.id} disabled={!view.availableActionIds[chosen.id]?.includes(a.id)} onClick={()=>void send({kind:'use',...refOf(chosen),actionId:a.id})}>{a.label}</button>)}
        {chosen.spec.stackable&&<>{qtyInput}<button type="button" disabled={!Number.isInteger(qty)||qty<1||qty>=chosen.quantity} onClick={()=>void send({kind:'split',...refOf(chosen),quantity:qty})}>{t('Разделить стопку','Split stack')}</button>
          <select aria-label={t('Соединить со стопкой','Merge with stack')} value={merge} onChange={e=>setMerge(e.target.value)}><option value="">—</option>{items.filter(i=>i.id!==chosen.id&&i.definitionId===chosen.definitionId&&i.definitionRevision===chosen.definitionRevision&&i.parentId===chosen.parentId).map(i=><option key={i.id} value={i.id}>{i.spec.title} ×{i.quantity}</option>)}</select>
          <button type="button" disabled={!target} onClick={()=>{if(target)void send({kind:'merge',...refOf(chosen),targetId:target.id,targetVersion:target.version});}}>{t('Соединить','Merge stacks')}</button></>}
        {manager&&<form key={chosen.id+':'+chosen.version} onSubmit={e=>{
          e.preventDefault();const form=new FormData(e.currentTarget);
          const properties=Object.fromEntries(Object.keys(chosen.properties).map(k=>[k,Number(form.get('prop-'+k))]));
          void send({kind:'adjust',...refOf(chosen),properties,...(chosen.charges!==null&&{charges:Number(form.get('charges'))}),
            ...(chosen.durability!==null&&{durability:Number(form.get('durability'))})});
        }}><details><summary>{t('Состояние экземпляра','Instance condition')}</summary>
          {Object.entries(chosen.properties).map(([k,v])=><label key={k}>{k}<input name={'prop-'+k} type="number" step={1} required defaultValue={v}/></label>)}
          {chosen.charges!==null&&<label>{t('Остаток зарядов','Remaining charges')}<input name="charges" type="number" min={0} max={chosen.spec.maxCharges??0} required defaultValue={chosen.charges}/></label>}
          {chosen.durability!==null&&<label>{t('Остаток прочности','Remaining durability')}<input name="durability" type="number" min={0} max={chosen.spec.maxDurability??0} required defaultValue={chosen.durability}/></label>}
          <button type="submit">{t('Сохранить состояние','Save condition')}</button></details></form>}
        {manager&&<button type="button" onClick={()=>confirmDelete===chosen.id?void send({kind:'delete',...refOf(chosen)}):setConfirmDelete(chosen.id)}>{confirmDelete===chosen.id?t('Подтвердить удаление','Confirm deletion'):t('Удалить экземпляр','Delete instance')}</button>}
      </fieldset>}
      {view.journal?.length>0&&<details><summary>{t('Журнал предметов','Item action journal')}</summary><ul>
        {view.journal.slice(0,12).map(entry=><li key={entry.id}><time dateTime={entry.createdAt}>
          {new Date(entry.createdAt).toLocaleTimeString(ru?'ru-RU':'en-GB',{hour:'2-digit',minute:'2-digit'})}</time>{' '}
          {entry.itemTitle} · {entry.actionLabel}{entry.chargesSpent?' · '+t('заряды','charges')+' −'+entry.chargesSpent:''}
          {entry.consumed?' · '+t('израсходовано','consumed')+' '+entry.consumed:''}
          {entry.resourceId&&entry.resourceDelta?' · '+systemName(entry.resourceId,view.effectiveLabels[entry.resourceId])+' '+(entry.resourceDelta>0?'+':'')+entry.resourceDelta:''}
        </li>)}
      </ul></details>}
      {manager&&!equipment&&<details><summary>{t('Выдать предмет','Grant an item')}</summary><fieldset disabled={frozen}><select aria-label={t('Опубликованный предмет','Published item')} value={grant} onChange={e=>{setGrant(e.target.value);setQty(1);}}><option value="">—</option>{catalog.flatMap(i=>i.published.map(r=><option key={i.id+'/'+r} value={i.id+'/'+r}>{i.document.title} · r{r}</option>))}</select>{qtyInput}
        <button type="button" disabled={!grant||qty<=0||!Number.isInteger(qty)} onClick={()=>{const [definitionId,rev]=grant.split('/');if(definitionId)void send({kind:'grant',definitionId,revision:Number(rev),quantity:qty});}}>{t('Выдать','Grant')}</button></fieldset></details>}
    </>}
  </section>;
}
