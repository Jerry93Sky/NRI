import { useEffect,useState } from 'react';
import type { CampaignAdventureView,ChronicleEntry,DirectorView } from '@nri/contracts/campaign-adventures';
import { LayoutFields } from './MaterialEditor';
import { DocumentPreview } from '../master-studio/DocumentPreview';
import { AudiencePicker,validAudience,type DraftAudience } from './AudiencePicker';
import type { Edit,Translate } from './labels';
function EntryForm({initial,view,edit,close,t}:{initial:ChronicleEntry;view:DirectorView;edit:Edit;close:()=>void;t:Translate}){
  const [entry,set]=useState(initial),[audience,setAudience]=useState<DraftAudience>(initial.audience);
  const [baseVersion,setBaseVersion]=useState<number|null>(view.version);
  const target=validAudience(audience);
  return <form className="adv-sheet" onSubmit={async e=>{
    e.preventDefault();if(!target)return;
    if(await edit({type:'CHRONICLE',entry:{...entry,audience:target}},baseVersion??view.version))close();
    else setBaseVersion(null);
  }}>
    <label>{t('Entry title','Название записи')}<input value={entry.title} maxLength={120} required onChange={e=>set({...entry,title:e.target.value})}/></label>
    <div className="adv-row"><label>{t('Session','Сессия')}<input type="number" min={1} max={10000} required value={entry.session} onChange={e=>set({...entry,session:Number(e.target.value)})}/></label>
    <label>{t('In-world date','Игровая дата')}<input value={entry.gameDate} maxLength={80} onChange={e=>set({...entry,gameDate:e.target.value})}/></label></div>
    <label>{t('Account and consequences','Событие и последствия')}<textarea value={entry.body} maxLength={8000} onChange={e=>set({...entry,body:e.target.value})}/></label>
    <label>{t('Private notes','Личные заметки')}<textarea value={entry.gmNotes} maxLength={4000} onChange={e=>set({...entry,gmNotes:e.target.value})}/></label>
    <label>{t('Related scene','Связанная сцена')}<select value={entry.nodeId??''} onChange={e=>set({...entry,nodeId:e.target.value||null})}>
      <option value="">{t('None','Без сцены')}</option>{view.nodes.map(n=><option key={n.id} value={n.id}>{n.title}</option>)}</select></label>
    {!!view.materials.length&&<details><summary>{t('Related materials','Связанные материалы')}</summary>{view.materials.map(m=><label key={m.id}>
      <input type="checkbox" checked={entry.related.includes(m.id)} onChange={e=>set({...entry,related:e.target.checked?[...entry.related,m.id]:entry.related.filter(id=>id!==m.id)})}/>{m.title}</label>)}</details>}
    <AudiencePicker value={audience} onChange={setAudience} members={view.members} t={t}/>
    <label><input type="checkbox" checked={entry.published} onChange={e=>set({...entry,published:e.target.checked})}/>{t('Publish to audience','Опубликовать для аудитории')}</label>
    <div className="adv-row"><button type="submit" disabled={!target}>{t('Save entry','Сохранить запись')}</button><button type="button" onClick={close}>{t('Cancel','Отмена')}</button></div>
  </form>;
}
export function Chronicle({view,edit,t,entryId,front}:{front:number;entryId:string;view:CampaignAdventureView;edit:Edit;t:Translate}){
  const [query,setQuery]=useState(''),[mode,setMode]=useState('all'),[active,setActive]=useState<ChronicleEntry|null>(null);
  useEffect(()=>{
    if(entryId)document.getElementById('adv-chronicle-'+entryId)?.scrollIntoView({block:'nearest'});
  },[entryId]);
  const rows=view.chronicle.filter(e=>(e.title+' '+e.body+' '+e.gameDate+' '+e.session).toLocaleLowerCase().includes(query.toLocaleLowerCase())
    && (mode==='all'||!('published' in e)||e.published===(mode==='published')));
  return <section data-testid="adventure-chronicle"><div className="adv-row">
    <input aria-label={t('Search chronicle','Поиск по хронике')} placeholder={t('Search chronicle','Поиск по хронике')} value={query} onChange={e=>setQuery(e.target.value)}/>
    {view.view==='DIRECTOR'&&<><select aria-label={t('Publication filter','Фильтр публикации')} value={mode} onChange={e=>setMode(e.target.value)}>
      <option value="all">{t('All entries','Все записи')}</option><option value="draft">{t('Drafts','Черновики')}</option><option value="published">{t('Published','Опубликованные')}</option></select>
      <button onClick={()=>setActive({id:crypto.randomUUID(),title:'',body:'',gmNotes:'',gameDate:'',session:1,published:false,audience:{scope:'GM'},related:[],nodeId:view.currentNodeId})}>
        {t('New entry','Новая запись')}</button></>}
  </div>
    {active&&view.view==='DIRECTOR'&&<EntryForm key={active.id} initial={active} view={view} edit={edit} close={()=>setActive(null)} t={t}/>}
    {rows.length===0&&!active&&<p>{t('No entries match this view.','В этом представлении пока нет записей.')}</p>}
    {[...rows].reverse().map(e=><article className="adv-sheet" id={'adv-chronicle-'+e.id} key={e.id}>
      <small>{t('Session','Сессия')} {e.session} · {e.gameDate}{'published' in e && !e.published?' · '+t('Draft','Черновик'):''}</small>
      <DocumentPreview title={e.title} text={e.body} template="DIARY"/>
      {view.view==='DIRECTOR'&&<LayoutFields front={front} layout={e.layout??null} onSave={layout=>void edit({type:'ENTRY_LAYOUT',entryId:e.id,layout})} t={t}/>}
      {'gmNotes' in e&&typeof e.gmNotes==='string'&&<><aside>{e.gmNotes}</aside><button onClick={()=>setActive(e as ChronicleEntry)}>{t('Edit entry','Изменить запись')}</button></>}
    </article>)}
  </section>;
}
