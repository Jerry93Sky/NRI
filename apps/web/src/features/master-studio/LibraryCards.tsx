import { useState } from 'react';
import { type Material, type MaterialDocument, type MaterialRow } from '@nri/contracts/master-studio';
import { DocumentPreview } from './DocumentPreview';
import { labels, libraryPath, symbols, type Localize } from './materialLabels';
import { api } from '../../services/api';

export function MaterialArt({row}:{row:MaterialRow}) {
  const url=row.hasCover?'cover':row.hasImage?'image':row.mapPreview?'thumbnail':null;
  return url?<img src={libraryPath+'/'+row.id+'/'+url+'?revision='+row.revision} loading="lazy" alt=""/>
    :<span aria-hidden="true" className={'ms-symbol kind-'+row.kind}>{symbols[row.kind]}</span>;
}
type Props={rows:MaterialRow[];results:MaterialRow[];view:string;t:Localize;open:(id:string)=>void;busy:boolean;refresh:()=>Promise<void>;report:(s:string)=>void};
export function LibraryCards({rows,results,view,t,open,busy,refresh,report}:Props){
  const [picked,setPicked]=useState<string[]>([]),[preview,setPreview]=useState<Material|null>(null);
  const [folder,setFolder]=useState(''),[working,setWorking]=useState(false),[selecting,setSelecting]=useState(false);
  const checked=picked.filter(id=>results.some(r=>r.id===id));
  const select=(id:string)=>setPicked(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);
  async function bulk(patch:Partial<Pick<MaterialDocument,'folder'|'favorite'|'archived'>>) {
    if(working||!checked.length)return;
    setWorking(true);report('');
    try {
      await api(libraryPath+'/batch',{method:'POST',body:JSON.stringify({items:checked.map(id=>({id,revision:rows.find(r=>r.id===id)!.revision})),patch})});
      await refresh();setPicked([]);setSelecting(false);setPreview(null);
    } catch {report(t('Не удалось обновить выбор. Проверьте соединение и актуальные версии.','Selection could not be updated. Check the connection and current revisions.'));await refresh().catch(()=>{})}
    finally{setWorking(false)}
  }
  async function peek(row:MaterialRow) {
    try {setPreview((await api<{material:Material}>(libraryPath+'/'+row.id+'/revisions/'+row.revision)).material)}
    catch {report(t('Предпросмотр недоступен.','Preview unavailable.'))}
  }
  return <><div className="ms-selection">
    <button aria-pressed={selecting} onClick={()=>{setSelecting(!selecting);setPicked([])}}>{t('Выбрать несколько','Select multiple')}</button>
    {selecting&&<><button onClick={()=>setPicked(results.slice(0,100).map(row=>row.id))}>{t('Выбрать до 100','Select up to 100')}</button>
      <span>{checked.length}</span><button disabled={working||!checked.length} onClick={()=>void bulk({favorite:true})}>★ {t('В избранное','Favorite')}</button>
      <button disabled={working||!checked.length} onClick={()=>void bulk({archived:!results[0]?.archived})}>{results[0]?.archived?t('Восстановить','Restore'):t('В архив','Archive')}</button>
      <input aria-label={t('Папка для выбранных','Folder for selection')} placeholder={t('Папка','Folder')} maxLength={80} value={folder} onChange={e=>setFolder(e.target.value)}/>
      <button disabled={working||!checked.length} onClick={()=>void bulk({folder})}>{t('Переместить','Move')}</button></>}
  </div>
  {preview&&<aside className="ms-inspect" aria-label={t('Предпросмотр материала','Material preview')}>
    <div><small>{t(...labels[preview.kind])} · v{preview.revision}</small><button onClick={()=>setPreview(null)}>{t('Закрыть просмотр','Close preview')}</button></div>
    <DocumentPreview title={preview.title} text={preview.publicText||preview.role} template={preview.documentTemplate} image={preview.coverImage??preview.image}/>
    <div>{preview.links.map(pin=><a key={pin.id} href={'#master-studio/'+pin.id}>{rows.find(r=>r.id===pin.id)?.title??t('Материал','Material')} ↗</a>)}
      <button onClick={()=>open(preview.id)}>{t('Редактировать','Edit')}</button></div>
  </aside>}
  <div className={'ms-grid ms-view-'+view}>{results.map(r=><article key={r.id} className={'ms-item'+(checked.includes(r.id)?' selected':'')} onContextMenu={e=>{e.preventDefault();void peek(r)}}>
    {selecting&&<input className="ms-pick" type="checkbox" aria-label={t('Выбрать ','Select ')+r.title} checked={checked.includes(r.id)} disabled={!checked.includes(r.id)&&checked.length>=100} onChange={()=>select(r.id)}/>}
    <button className="ms-card" onClick={()=>selecting?select(r.id):open(r.id)} disabled={busy}>
      <MaterialArt row={r}/><span className="ms-card-text"><small>{t(...labels[r.kind])} · v{r.revision}{r.favorite?' ★':''}</small><strong>{r.title}</strong>
      <span>{[r.folder,...r.tags.map(tag=>'#'+tag)].filter(Boolean).join(' · ')}</span>
      {view==='detail'&&r.excerpt&&<span>{r.excerpt}</span>}</span></button>
    <footer><span>{t('Использований','Uses')} · {r.usageCount??0}</span><button aria-label={t('Просмотр ','Preview ')+r.title} onClick={()=>void peek(r)}>{t('Просмотр','Preview')} ↗</button></footer>
  </article>)}</div></>;
}
