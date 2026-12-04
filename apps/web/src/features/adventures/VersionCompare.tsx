import { compareAdventureVersions, type AdventureDocument } from '@nri/contracts/adventures';
import type {MaterialRow} from '@nri/contracts/master-studio';
import {nodeKindName,type Translate} from './graphModel';
const labels:Record<string,[string,string]>={title:['Title','Название'],description:['Description','Описание'],author:['Author','Автор'],cover:['Cover','Обложка'],tags:['Tags','Метки'],
  players:['Players','Игроки'],duration:['Duration','Длительность'],rulesPin:['Rules','Правила'],startNodeId:['Starting node','Начальный узел'],kind:['Type','Тип'],
  publicText:['Public description','Публичное описание'],gmNotes:['GM notes','Заметки ведущего'],chapter:['Chapter','Глава'],visibility:['Visibility','Видимость'],
  materials:['Materials','Материалы'],x:['Horizontal position','Горизонтальная позиция'],y:['Vertical position','Вертикальная позиция'],
  from:['From','Откуда'],to:['Destination','Куда'],condition:['Condition','Условие']};
export function VersionCompare({old,current,materials,t}:{old:AdventureDocument;current:AdventureDocument;materials:MaterialRow[];t:Translate}){
  const diff=compareAdventureVersions(old,current);
  const title=(field:string)=>labels[field]?t(...labels[field]):field;
  function show(field:string,value:unknown,doc:AdventureDocument):string{
    if(value==null||value==='')return '—';
    if(['startNodeId','from','to'].includes(field))return doc.nodes.find(n=>n.id===value)?.title??'—';
    if(field==='materials')return (value as AdventureDocument['nodes'][number]['materials']).map(p=>(materials.find(r=>r.id===p.id)?.title??t('Unavailable material','Недоступный материал'))+' · r'+p.revision).join(', ')||'—';
    if(field==='kind')return nodeKindName(value as AdventureDocument['nodes'][number]['kind'],t);
    if(field==='visibility')return value==='GM_ONLY'?t('GM only','Ведущему'):t('Public description','Публичное описание');
    if(field==='rulesPin'){const pin=value as NonNullable<AdventureDocument['rulesPin']>;return pin.packageId+' · '+pin.version;}
    return Array.isArray(value)?value.join(', '):String(value);
  }
  function changes(a:Record<string,unknown>,b:Record<string,unknown>,fields:string[]){return <dl>{fields.map(f=><div key={f}><dt>{title(f)}</dt>
    <dd><del>{show(f,a[f],old)}</del><ins>{show(f,b[f],current)}</ins></dd></div>)}</dl>;}
  const unchanged=!diff.metadata.length&&!diff.reordered&&(['nodes','edges'] as const).every(k=>Object.values(diff[k]).every(v=>!v.length));
  return <section aria-label={t('Revision differences','Различия ревизий')} className="adv-diff">
    {unchanged?<p>{t('No differences.','Различий нет.')}</p>:<>
      {diff.metadata.length>0&&changes(old,current,diff.metadata)}
      {diff.reordered&&<p>{t('Node order changed.','Изменился порядок узлов.')}</p>}
      {(['nodes','edges'] as const).map(key=><div key={key}><h4>{key==='nodes'?t('Nodes','Узлы'):t('Transitions','Переходы')}</h4>
        {diff[key].added.map(id=><p key={id}><ins>＋ {current[key].find(n=>n.id===id)?.title}</ins></p>)}
        {diff[key].removed.map(id=><p key={id}><del>− {old[key].find(n=>n.id===id)?.title}</del></p>)}
        {diff[key].changed.map(id=>{const a=old[key].find(n=>n.id===id)!,b=current[key].find(n=>n.id===id)!;
          const fields=Object.keys(b).filter(k=>JSON.stringify(a[k as keyof typeof a])!==JSON.stringify(b[k as keyof typeof b]));
          return <details key={id} open><summary>{b.title}</summary>{changes(a,b,fields)}</details>;})}</div>)}
    </>}</section>;
}