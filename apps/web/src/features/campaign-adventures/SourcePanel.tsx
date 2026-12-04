import { useEffect,useState } from 'react';
import { campaignImportKinds,releasePreviewSchema,type DirectorView,type ReleasePreview } from '@nri/contracts/campaign-adventures';
import type { MaterialRow } from '@nri/contracts/master-studio';
import { api } from '../../services/api';
import { term,type Edit,type Translate } from './labels';

export function SourcePanel({view,path,edit,t,onKeep}:{onKeep:()=>void;view:DirectorView;path:string;edit:Edit;t:Translate}){
  const [library,setLibrary]=useState<MaterialRow[]>([]),[query,search]=useState(''),[choice,choose]=useState('');
  const [revision,setRevision]=useState(''),[preview,setPreview]=useState<ReleasePreview|null>(null);
  const [error,setError]=useState(''),[previewError,setPreviewError]=useState(false),[placed,place]=useState(true);
  useEffect(()=>{
    const controller=new AbortController();
    void api<{materials:MaterialRow[]}>('/api/master-studio/materials',{signal:controller.signal})
      .then(r=>{if(!controller.signal.aborted)setLibrary(r.materials);}).catch(()=>{if(!controller.signal.aborted)setError('library');});
    return ()=>controller.abort();
  },[]);
  useEffect(()=>{
    if(view.revision===null)return;
    const controller=new AbortController();
    setPreview(null);setPreviewError(false);
    void api<unknown>(path+'/release-preview'+(revision?'?revision='+revision:''),{signal:controller.signal})
      .then(r=>{if(!controller.signal.aborted)setPreview(releasePreviewSchema.parse(r));})
      .catch(()=>{if(!controller.signal.aborted)setPreviewError(true);});
    return ()=>controller.abort();
  },[path,revision,view.revision,view.version]);
  const existing=new Set(view.materials.map(m=>m.sourceId));
  const options=library.filter(m=>!m.archived&&!existing.has(m.id)&&(campaignImportKinds as readonly string[]).includes(m.kind)&&m.title.toLowerCase().includes(query.toLowerCase()));
  const selected=options.find(m=>m.id===choice)??options[0];
  return <section className="adv-source">
    <article className="adv-sheet"><h3>{t('Bring from Master Studio','Добавить из Master Studio')}</h3>
      <p>{t('A private copy for this campaign. Maps and characters are imported as handouts.','Закрытая копия для этой кампании. Карты и персонажи добавляются как раздаточные материалы.')}</p>
      <label>{t('Search personal library','Поиск в личной библиотеке')}<input value={query} onChange={e=>search(e.target.value)}/></label>
      {selected?<><label>{t('Library material','Материал библиотеки')}<select value={selected.id} onChange={e=>choose(e.target.value)}>{options.map(m=><option key={m.id} value={m.id}>{m.title} · r{m.revision}</option>)}</select></label>
        <label><input type="checkbox" checked={placed} onChange={e=>place(e.target.checked)}/>{t('Place on lobby board','Разместить в лобби')}</label>
        <button onClick={()=>void edit({type:'IMPORT',id:selected.id,revision:selected.revision,place:placed})}>{t('Import private copy','Добавить закрытую копию')}</button></>:
        <p>{error?t('The library could not be loaded.','Не удалось загрузить библиотеку.'):t('No matching materials to add.','Нет подходящих материалов для добавления.')}</p>}
    </article>
    {view.revision!==null&&<article className="adv-sheet"><h3>{t('Compare published releases','Сравнение выпусков')}</h3>
      <p>{t('This campaign uses release','Кампания использует выпуск')} {view.revision}. {t('Preview leaves the live game intact.','Просмотр сохраняет текущее состояние игры.')}</p>
      {previewError?<p>{t('Source releases are accessible to their original owner.','Выпуски исходника доступны его владельцу.')}</p>:preview?<><label>{t('Compare with release','Сравнить с выпуском')}<select value={preview.selected} onChange={e=>setRevision(e.target.value)}>
        {preview.available.map(r=><option key={r} value={r}>v{r}</option>)}</select></label>
        {preview.changes.length?<ul className="adv-changes">{preview.changes.map((c,i)=><li key={i}>
          <small>{term(c.entity,t)} · {term(c.change,t)}</small><b>{c.label}</b>
          {c.fields.length>0&&<p>{c.fields.map(k=>term(k,t)).join(' · ')}</p>}
          {c.before&&<div>− {c.before}</div>}{c.after&&<div>+ {c.after}</div>}
          {c.conflict&&<em>{t('Touches prepared or active campaign content','Затрагивает подготовленный или действующий материал кампании')}</em>}
        </li>)}</ul>:<p>{t('The two releases match.','Выпуски совпадают.')}</p>}
        <div className="adv-row"><button type="button" onClick={onKeep}>{t('Keep current release','Сохранить текущий выпуск')}</button>
          <a href={'#adventures/'+preview.adventureId+'?revision='+preview.selected}>{t('Open published source','Открыть опубликованный исходник')}</a></div>
        <p>{t('To run another release, deploy it into a separate campaign.','Для игры по другому выпуску разверните его в отдельной кампании.')}</p></>:<p>{t('Loading releases…','Загружаем выпуски…')}</p>}
    </article>}</section>;
}
