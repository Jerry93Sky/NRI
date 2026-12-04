import {useState} from 'react';
import {adventureKinds,adventureLimits,type AdventureDocument,type AdventureEdge,type AdventureNode} from '@nri/contracts/adventures';
import type {MaterialRow} from '@nri/contracts/master-studio';
import {nodeKindName,type Translate} from './AdventureGraph';
import {PinnedTitle} from './PinnedTitle';
export function NodeInspector({doc,node,materials,edit,copy,remove,t}:{doc:AdventureDocument;node:AdventureNode;materials:MaterialRow[];
  edit:(doc:AdventureDocument)=>void;copy:()=>void;remove:()=>void;t:Translate}){
  const [destination,setDestination]=useState(''),[name,setName]=useState(''),[material,setMaterial]=useState('');
  function change(patch:Partial<AdventureNode>){edit({...doc,nodes:doc.nodes.map(n=>n.id===node.id?{...n,...patch}:n)});}
  function edgeChange(id:string,patch:Partial<AdventureEdge>){edit({...doc,edges:doc.edges.map(e=>e.id===id?{...e,...patch}:e)});}
  const links=doc.edges.filter(e=>e.from===node.id);
  return <div className="adv-fields"><h3>{t('Node properties','Свойства узла')}</h3>
    <label>{t('Node title','Название узла')}<input maxLength={100} value={node.title} onChange={e=>change({title:e.target.value})}/></label>
    <details><summary>{t('Author synopsis','Авторское описание')}</summary><textarea aria-label={t('Author synopsis','Авторское описание')} maxLength={4000} value={node.description} onChange={e=>change({description:e.target.value})}/></details>
    <label>{t('Node type','Тип узла')}<select aria-label={t('Node type','Тип узла')} value={node.kind} onChange={e=>change({kind:e.target.value as AdventureNode['kind']})}>{adventureKinds.map(k=><option key={k} value={k}>{nodeKindName(k,t)}</option>)}</select></label>
    <label>{t('Chapter or group','Глава или группа')}<input list="adv-chapters" maxLength={80} value={node.chapter} onChange={e=>change({chapter:e.target.value})}/></label>
    <datalist id="adv-chapters">{[...new Set(doc.nodes.map(n=>n.chapter).filter(Boolean))].map(s=><option key={s}>{s}</option>)}</datalist>
    <label>{t('Scene visibility','Видимость сцены')}<select aria-label={t('Scene visibility','Видимость сцены')} value={node.visibility} onChange={e=>change({visibility:e.target.value as AdventureNode['visibility']})}>
      <option value="PUBLIC">{t('Public description on the table','Публичное описание на столе')}</option><option value="GM_ONLY">{t('GM only · hide scene description','Ведущему · скрыть описание сцены')}</option></select></label>
    <label>{t('Public description','Публичное описание')}<textarea aria-label={t('Public description','Публичное описание')} maxLength={4000} value={node.publicText} onChange={e=>change({publicText:e.target.value})}/></label>
    <label>{t('GM notes','Заметки ведущего')}<textarea aria-label={t('GM notes','Заметки ведущего')} maxLength={4000} value={node.gmNotes} onChange={e=>change({gmNotes:e.target.value})}/></label>
    <div className="adv-btns"><button disabled={doc.startNodeId===node.id} onClick={()=>edit({...doc,startNodeId:node.id})}>{t('Set as start','Начать отсюда')}</button>
      <button onClick={copy} disabled={doc.nodes.length>=adventureLimits.nodes}>{t('Copy node','Копировать узел')}</button><button onClick={remove}>{t('Delete node','Удалить узел')}</button></div>
    <section><h3>{t('Pinned materials','Закреплённые материалы')}</h3>{node.materials.map(pin=>{
      const row=materials.find(m=>m.id===pin.id);return <div key={pin.id} className="adv-pin">{row?<a href={'#master-studio/'+row.id}><PinnedTitle pin={pin} row={row} t={t}/></a>:<span>{t('Unavailable material','Недоступный материал')} · r{pin.revision}</span>}
        {row&&row.revision!==pin.revision&&<button onClick={()=>change({materials:node.materials.map(p=>p.id===pin.id?{id:row.id,revision:row.revision}:p)})}>{t('Pin','Закрепить')} r{row.revision}</button>}
        <button aria-label={t('Remove material','Убрать материал')+' '+(row?.title??'')} onClick={()=>change({materials:node.materials.filter(p=>p.id!==pin.id)})}>×</button></div>;
    })}<label>{t('Library material','Материал библиотеки')}<select aria-label={t('Library material','Материал библиотеки')} value={material} onChange={e=>setMaterial(e.target.value)}>
      <option value="">{t('Choose material','Выберите материал')}</option>{materials.filter(m=>!m.archived&&!node.materials.some(p=>p.id===m.id)).map(m=><option key={m.id} value={m.id}>{m.title} · r{m.revision}</option>)}</select></label>
      <button disabled={!material||node.materials.length>=48} onClick={()=>{const m=materials.find(v=>v.id===material);if(m)change({materials:[...node.materials,{id:m.id,revision:m.revision}]});setMaterial('');}}>{t('Attach material','Прикрепить материал')}</button></section>
    <section><h3>{t('Transitions','Переходы')}</h3>
      {links.map(edge=><details key={edge.id}><summary>{edge.title} → {doc.nodes.find(n=>n.id===edge.to)?.title}</summary><div className="adv-fields">
        <label>{t('Name','Название')}<input value={edge.title} maxLength={100} onChange={e=>edgeChange(edge.id,{title:e.target.value})}/></label>
        <label>{t('Leads to','Ведёт к')}<select value={edge.to} onChange={e=>edgeChange(edge.id,{to:e.target.value})}>{doc.nodes.map(n=><option key={n.id} value={n.id}>{n.title}</option>)}</select></label>
        {(['description','condition','gmNotes'] as const).map((field,i)=><label key={field}>{[t('Description','Описание'),t('Condition','Условие'),t('GM notes','Заметки ведущего')][i]}<textarea value={edge[field]} maxLength={4000} onChange={e=>edgeChange(edge.id,{[field]:e.target.value})}/></label>)}
        <button onClick={()=>edit({...doc,edges:doc.edges.filter(e=>e.id!==edge.id)})}>{t('Delete transition','Удалить переход')}</button></div></details>)}
      <label>{t('Destination','Назначение')}<select aria-label={t('Destination','Назначение')} value={destination} onChange={e=>setDestination(e.target.value)}><option value="">{t('Choose node','Выберите узел')}</option>{doc.nodes.map(n=><option key={n.id} value={n.id}>{n.title}</option>)}</select></label>
      <label>{t('Transition label','Название перехода')}<input maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>
      <button disabled={!destination||!name.trim()||doc.edges.length>=adventureLimits.edges} onClick={()=>{edit({...doc,edges:[...doc.edges,{id:crypto.randomUUID(),from:node.id,to:destination,title:name.trim(),condition:'',description:'',gmNotes:''}]});setName('');setDestination('');}}>{t('Add transition','Добавить переход')}</button>
    </section>
  </div>;
}
