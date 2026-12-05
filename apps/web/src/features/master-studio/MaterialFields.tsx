import { raster } from '../map-studio/ResourceLibrary';
import { useEffect, useRef, useState } from 'react';
import { type Material, type MaterialDocument, type MaterialRow } from '@nri/contracts/master-studio';
import type { MapProjectRow } from '@nri/contracts/map-studio';
import { api } from '../../services/api';
import {PreparedLoot} from './PreparedLoot';
import { EncounterCanvas } from './EncounterCanvas';
import { HandoutAuthor } from './HandoutAuthor';
import { editableMaterial } from '@nri/contracts/master-studio';
import { labels, libraryPath, symbols, type Localize } from './materialLabels';

type Props={ document:MaterialDocument; rows:MaterialRow[]; id:string; change:(patch:Partial<MaterialDocument>)=>void; t:Localize;
  report:(message:string)=>void; snapshot:Material['characterSnapshot'] };
type Template={id:string;name:string;revision:number;pin:{packageId:string;version:string}};
type MapPin=MaterialDocument['mapPins'][number];
const pinnedThumb=(p:MapPin)=>'/api/master-studio/maps/'+p.id+'/revisions/'+p.revision+'/thumbnail?projection='+p.projection;
export function MaterialFields({document:d,rows,id,change,t,report,snapshot}:Props){
  const [maps,setMaps]=useState<MapProjectRow[]>([]);
  const [templates,setTemplates]=useState<Template[]>([]);
  const [mapId,setMapId]=useState(''),[revision,setRevision]=useState(1),[projection,setProjection]=useState<MapPin['projection']>('TOP_DOWN');
  const [revisions,setRevisions]=useState<number[]>([]);
  const [link,setLink]=useState(''),[group,setGroup]=useState('');
  const [adding,setAdding]=useState(false),[groupNotice,setGroupNotice]=useState('');
  const isDocument=['DOCUMENT','NOTE','CLUE','IMAGE','DIALOGUE'].includes(d.kind);
  const own=rows.find(r=>r.id===id);
  const moveLink=(from:number,to:number)=>{
    if(from<0||to<0||from>=d.links.length||to>=d.links.length||from===to)return;
    const next=[...d.links];next.splice(to,0,next.splice(from,1)[0]!);change({links:next});
  };
  async function addToGroup() {
    if(!own||!group||adding)return;setAdding(true);setGroupNotice('');
    try{
      const {material}=await api<{material:Material}>(libraryPath+'/'+group);
      if(!material.links.some(p=>p.id===id))await api(libraryPath+'/'+group,{method:'PUT',body:JSON.stringify({expectedRevision:material.revision,document:{...editableMaterial(material),links:[...material.links,{id,revision:own.revision}]}})});
      setGroupNotice(t('Добавлен в группу','Added to group'));
    }catch{report(t('Группа изменилась или недоступна.','Group changed or is unavailable.'))}finally{setAdding(false)}
  }
  const [rights,setRights]=useState(false);
  const imageInput=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    const controller=new AbortController();const options={signal:controller.signal};
    void api<{projects:MapProjectRow[]}>('/api/map-studio/projects',options).then(r=>setMaps(r.projects)).catch(()=>{});
    if(d.kind==='NPC')void api<{items:Template[]}>('/api/character-templates?limit=100',options).then(r=>setTemplates(r.items)).catch(()=>{});
    return ()=>controller.abort();
  },[d.kind]);
  useEffect(()=>{
    const controller=new AbortController();setRevisions([]);
    if(mapId)void api<{revisions:{revision:number}[]}>('/api/map-studio/projects/'+mapId+'/revisions',{signal:controller.signal}).then(r=>setRevisions(r.revisions.map(v=>v.revision))).catch(()=>{});
    return ()=>controller.abort();
  },[mapId]);
  const pinMap=(pin:MapPin={id:mapId,revision,projection})=>{
    if(!pin.id)return;
    const mapId=pin.id;
    if(d.kind==='ENCOUNTER'){
      if(d.placements.length && d.mapPins[0]?.id!==mapId && !window.confirm(t('Сбросить расстановку для другой карты?','Clear placements for the other map?')))return;
      change({mapPins:[pin], placements:d.mapPins[0]?.id===mapId?d.placements:[]});
    }else change({mapPins:[...d.mapPins.filter(v=>v.id!==mapId),pin]});
    setMapId('');
  };
  const multiline=(key:'conditions'|'goals'|'outcomes'|'actions',label:string)=><label>{label}<textarea aria-label={label} rows={3} value={d[key].join('\n')}
    onChange={e=>change({[key]:e.target.value.split('\n')})} placeholder={t('По одному на строку','One per line')}/></label>;
  return <>{d.kind==='LOCATION'&&d.coverImage&&<img className="ms-place-cover" src={d.coverImage} alt=""/>}<div className={'ms-dossier dossier-'+d.kind.toLowerCase()}><aside className="ms-dossier-aside">
    {d.image?<img className="ms-identity-art" src={d.image} alt=""/>:d.mapPins[0]?<img className="ms-identity-art" src={pinnedThumb(d.mapPins[0])} alt=""/>:<span className={'ms-symbol kind-'+d.kind}>{symbols[d.kind]}</span>}
    <strong>{d.title||t(...labels[d.kind])}</strong>
    {(d.role||d.folder)&&<small>{d.role||d.folder}</small>}
    {([[isDocument||d.kind!=='ENCOUNTER','ms-story',t('Описание','Description')],[d.kind==='NPC','ms-npc',t('Досье','Dossier')],[['LOCATION','MAP','ENCOUNTER','SITUATION'].includes(d.kind),'ms-maps',t('Карты','Maps')],[d.kind==='ENCOUNTER','ms-placement',t('Расстановка','Placement')],[true,'ms-links',t('Связи','References')],[true,'ms-media',t('Изображение','Image')],[true,'ms-notes',t('Секреты ведущего','GM secrets')]] as [boolean,string,string][]).filter(([on])=>on).map(([,section,label])=><button type="button" key={section} onClick={()=>{const el=document.getElementById(section);if(el instanceof HTMLDetailsElement)el.open=true;el?.scrollIntoView({block:'start'})}}>{label}</button>)}
  </aside><div className="ms-dossier-main">
    {isDocument?<HandoutAuthor d={d} change={change} t={t}/>:<label id="ms-story">{t('Публичное описание','Public description')}<textarea aria-label={t('Публичное описание','Public description')} rows={4} maxLength={16000} value={d.publicText} onChange={e=>change({publicText:e.target.value})}/></label>}
    {d.kind==='NPC'&&<section id="ms-npc"><h3>{t('Персонаж ведущего','NPC dossier')}</h3>
      <div className="ms-row"><label>{t('Роль','Role')}<input maxLength={250} value={d.role} onChange={e=>change({role:e.target.value})}/></label>
        <label>{t('Мотивация','Motivation')}<input maxLength={1000} value={d.motivation} onChange={e=>change({motivation:e.target.value})}/></label></div>
      <div className="ms-two">{([['appearance','Внешность','Appearance'],['personality','Характер','Personality'],['biography','Биография','Biography'],['relationships','Отношения','Relationships']] as const).map(([key,ru,en])=><label key={key}>{t(ru,en)}<textarea aria-label={t(ru,en)} rows={2} maxLength={key==='biography'?6000:3000} value={d[key]??''} onChange={e=>change({[key]:e.target.value})}/></label>)}</div>
      <label>{t('Лист Character Studio','Character Studio sheet')}<select aria-label={t('Лист Character Studio','Character Studio sheet')} value={d.characterPin?d.characterPin.id+'@'+d.characterPin.revision:''}
        onChange={e=>{const template=templates.find(v=>v.id+'@'+v.revision===e.target.value);change({...(!d.title.trim()&&template?{title:template.name}:{}),characterPin:template?{id:template.id,revision:template.revision}:null})}}>
        <option value="">{t('Сюжетный NPC','Narrative NPC')}</option>
        {d.characterPin&&!templates.some(v=>v.id===d.characterPin?.id&&v.revision===d.characterPin.revision)&&<option value={d.characterPin.id+'@'+d.characterPin.revision}>{snapshot?.name} · v{d.characterPin.revision}</option>}
        {templates.map(v=><option key={v.id} value={v.id+'@'+v.revision}>{v.name} · v{v.revision} · {v.pin.packageId} {v.pin.version}</option>)}</select></label>
      {d.characterPin&&<a href={'#characters/'+d.characterPin.id}>{t('Открыть шаблон Character Studio','Open Character Studio template')} ↗</a>}
      {own&&rows.some(r=>r.kind==='NPC_GROUP'&&!r.archived)&&<div className="ms-row"><label>{t('Группа NPC','NPC group')}<select value={group} onChange={e=>setGroup(e.target.value)}>
        <option value="">{t('Выберите группу','Choose group')}</option>{rows.filter(r=>r.kind==='NPC_GROUP'&&!r.archived).map(r=><option key={r.id} value={r.id}>{r.title}</option>)}</select></label>
        <button type="button" disabled={!group||adding} onClick={()=>void addToGroup()}>{t('Добавить версию в группу','Add revision to group')} · v{own.revision}</button>{groupNotice}</div>}
      {snapshot && <details><summary>{snapshot.name} · {snapshot.pin.packageId} {snapshot.pin.version}</summary><dl>{Object.entries(snapshot.values).map(([field,value])=><div key={field}><dt>{field}</dt><dd>{String(value)}</dd></div>)}</dl></details>}
    </section>}
    {['QUEST','NPC','EVENT','SITUATION','ENCOUNTER'].includes(d.kind)&&<section className="ms-two">
      {['QUEST','ENCOUNTER','SITUATION','EVENT'].includes(d.kind)&&multiline('conditions',t('Начальные условия','Starting conditions'))}
      {['QUEST','NPC'].includes(d.kind)&&multiline('goals',t('Цели и подцели','Objectives and subgoals'))}
      {['QUEST','EVENT','SITUATION','ENCOUNTER'].includes(d.kind)&&multiline('outcomes',t('Возможные исходы','Possible outcomes'))}
      {d.kind==='EVENT'&&multiline('actions',t('Подготовленные действия','Prepared actions'))}
    </section>}
    {['MAP','LOCATION','ENCOUNTER','SITUATION'].includes(d.kind)&&<section id="ms-maps" onDragOver={e=>{if(e.dataTransfer.types.includes('application/x-everdoor-map'))e.preventDefault()}} onDrop={e=>{const m=maps.find(m=>m.id===e.dataTransfer.getData('application/x-everdoor-map'));if(m){e.preventDefault();pinMap({id:m.id,revision:m.revision,projection:m.projection??'TOP_DOWN'})}}}><h3>{t('Закреплённые карты','Pinned maps')}</h3>
      <div className="ms-map-picker">{maps.filter(m=>!m.archivedAt&&!d.mapPins.some(p=>p.id===m.id)).map(m=><button key={m.id} type="button" draggable onDragStart={e=>e.dataTransfer.setData('application/x-everdoor-map',m.id)}
        onClick={()=>pinMap({id:m.id,revision:m.revision,projection:m.projection??'TOP_DOWN'})}><img alt="" loading="lazy" src={'/api/map-studio/projects/'+m.id+'/thumbnail?r='+m.revision}/><span>+ {m.title}</span></button>)}</div>
      {d.mapPins.map((pin,index)=><div className="ms-pin ms-map-pin" key={pin.id}><img loading="lazy" src={pinnedThumb(pin)} alt=""/><a href={'#maps/'+pin.id}>{maps.find(m=>m.id===pin.id)?.title??t('Карта','Map')} · v{pin.revision} ↗</a>
        {d.mapPins.length>1&&<button type="button" disabled={!index} aria-label={t('Поднять карту','Move map up')} onClick={()=>{const next=[...d.mapPins];next.splice(index-1,0,next.splice(index,1)[0]!);change({mapPins:next})}}>↑</button>}
        <select aria-label={t('Проекция','Projection')} value={pin.projection} onChange={e=>change({mapPins:d.mapPins.map(p=>p.id===pin.id?{...p,projection:e.target.value as MapPin['projection']}:p)})}>
          <option value="TOP_DOWN">2D</option><option value="DIMETRIC">2.5D</option></select>
        <button type="button" onClick={()=>{if(d.placements.length&&!window.confirm(t('Снять карту вместе с расстановкой?','Remove map and placements?')))return;change({mapPins:d.mapPins.filter(p=>p.id!==pin.id),placements:[]})}}>{t('Снять','Unpin')}</button></div>)}
      <div className="ms-row"><label>{t('Проект Map Studio','Map Studio project')}<select aria-label={t('Проект Map Studio','Map Studio project')} value={mapId} onChange={e=>{const m=maps.find(m=>m.id===e.target.value);setMapId(m?.id??'');setRevision(m?.revision??1);setProjection(m?.projection??'TOP_DOWN')}}>
        <option value="">{t('Выберите карту','Choose map')}</option>{maps.filter(m=>!m.archivedAt).map(m=><option key={m.id} value={m.id}>{m.title}</option>)}</select></label>
        {mapId&&<><label>{t('Ревизия карты','Map revision')}<select aria-label={t('Ревизия карты','Map revision')} value={revision} onChange={e=>setRevision(Number(e.target.value))}>{[...new Set([revision,...revisions])].sort((a,b)=>b-a).map(v=><option key={v}>{v}</option>)}</select></label>
          <label>{t('Проекция','Projection')}<select aria-label={t('Проекция','Projection')} value={projection} onChange={e=>setProjection(e.target.value as MapPin['projection'])}><option value="TOP_DOWN">2D</option><option value="DIMETRIC">2.5D</option></select></label></>}
        <button type="button" disabled={!mapId} onClick={()=>pinMap()}>{t('Закрепить карту','Pin map')}</button></div>
    </section>}
    {d.kind==='ENCOUNTER'&&<PreparedLoot value={d.loot} change={loot=>change({loot})} t={t}/>}
    {d.kind==='ENCOUNTER'&&<div id="ms-placement"><EncounterCanvas document={d} rows={rows} change={change} t={t}/></div>}
    <section id="ms-links"><h3>{d.kind==='NPC_GROUP'?t('Участники группы','Group members'):t('Связанные материалы','Related materials')}</h3>
      {d.links.map((pin,i)=><div className="ms-pin" key={pin.id} draggable onDragStart={e=>e.dataTransfer.setData('application/x-everdoor-link',pin.id)} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();moveLink(d.links.findIndex(p=>p.id===e.dataTransfer.getData('application/x-everdoor-link')),i)}}>
        <a href={'#master-studio/'+pin.id}>{rows.find(r=>r.id===pin.id)?.title??t('Материал','Material')} · v{pin.revision} ↗</a>
        <button type="button" aria-label={t('Поднять связь','Move link up')} disabled={!i} onClick={()=>moveLink(i,i-1)}>↑</button><button type="button" aria-label={t('Опустить связь','Move link down')} disabled={i===d.links.length-1} onClick={()=>moveLink(i,i+1)}>↓</button>
        <button type="button" onClick={()=>change({links:d.links.filter(p=>p.id!==pin.id)})}>{t('Снять','Unpin')}</button></div>)}
      <div className="ms-row"><label>{t('Материал','Material')}<select aria-label={t('Материал','Material')} value={link} onChange={e=>setLink(e.target.value)}>
        <option value="">{t('Выберите материал','Choose material')}</option>{rows.filter(r=>!r.archived&&r.id!==id&&!d.links.some(p=>p.id===r.id)&&(d.kind!=='NPC_GROUP'||r.kind==='NPC')).map(r=><option value={r.id} key={r.id}>{r.title} · {t(...labels[r.kind])} · v{r.revision}</option>)}</select></label>
        <button type="button" disabled={!link} onClick={()=>{const row=rows.find(r=>r.id===link);if(row)change({links:[...d.links,{id:row.id,revision:row.revision}]});setLink('')}}>{t('Связать','Link material')}</button></div>
    </section>
    <details className="ms-hierarchy" open={!own||undefined}><summary>{t('Папка, теги и избранное','Folder, tags and favorites')}</summary>
    <div className="ms-row"><label>{t('Папка','Folder')}<input maxLength={80} list="ms-folders" value={d.folder} onChange={e=>change({folder:e.target.value})}/></label>
      <datalist id="ms-folders">{[...new Set(rows.map(r=>r.folder).filter(Boolean))].map(s=><option key={s}>{s}</option>)}</datalist>
      <label>{t('Теги через запятую','Comma-separated tags')}<input value={d.tags.join(',')} onChange={e=>change({tags:e.target.value.split(',')})}/></label>
      <label className="ms-check"><input type="checkbox" checked={d.favorite} onChange={e=>change({favorite:e.target.checked})}/>{t('Избранное','Favorite')}</label></div>
    <label>{t('Подтип','Subtype')}<input maxLength={100} value={d.subtype} onChange={e=>change({subtype:e.target.value})}/></label>
    </details>
    <details id="ms-media" className="ms-media" open={d.kind==='IMAGE'||undefined}><summary>{d.kind==='NPC'?t('Портрет','Portrait'):t('Иллюстрация','Illustration')}</summary>
      {d.image&&<div><img src={d.image} alt={d.title}/><button type="button" onClick={()=>change({image:null})}>{t('Убрать изображение','Remove image')}</button></div>}
      <label className="ms-check"><input type="checkbox" checked={rights} onChange={e=>setRights(e.target.checked)}/>{t('У меня есть право использовать изображение','I have permission to use this image')}</label>
      <input ref={imageInput} type="file" accept="image/png,image/jpeg,image/webp" disabled={!rights} aria-label={t('Файл изображения','Image file')} onChange={async e=>{
        const file=e.target.files?.[0];if(!file)return;try{change({image:await raster(file)});report('')}catch{report(t('Выберите PNG, JPEG или WebP до 6 МиБ.','Choose a PNG, JPEG or WebP up to 6 MiB.'))}
        if(imageInput.current)imageInput.current.value='';
      }}/>
      {d.kind==='LOCATION'&&<div className="ms-row"><label>{t('Обложка локации','Location cover')}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={!rights} onChange={async e=>{
        const input=e.currentTarget,file=input.files?.[0];if(!file)return;try{change({coverImage:await raster(file)});report('')}catch{report(t('Выберите PNG, JPEG или WebP до 6 МиБ.','Choose a PNG, JPEG or WebP up to 6 MiB.'))}input.value='';
      }}/></label>{d.coverImage&&<button type="button" onClick={()=>change({coverImage:null})}>{t('Снять обложку','Remove cover')}</button>}</div>}</details>
      <label id="ms-notes" className="ms-secrets">{t('Заметки ведущего','GM notes')}<textarea aria-label={t('Заметки ведущего','GM notes')} rows={3} maxLength={16000} value={d.gmNotes} onChange={e=>change({gmNotes:e.target.value})}/></label>
  {d.kind==='LOCATION'&&<label>{t('Секреты места','Secrets of the place')}<textarea aria-label={t('Секреты места','Secrets of the place')} maxLength={6000} rows={2} value={d.locationSecrets??''} onChange={e=>change({locationSecrets:e.target.value})}/></label>}
  </div></div></>;
}
