import { useCallback, useEffect, useRef, useState } from 'react';
import { editableMaterial, materialDocumentSchema, type Material, type MaterialDocument, type MaterialKind, type MaterialRow } from '@nri/contracts/master-studio';
import { api } from '../../services/api';
import { errorLabel, labels, libraryPath, type Localize } from './materialLabels';
import { MaterialFields } from './MaterialFields';
import { LibraryCards } from './LibraryCards';
import { MaterialReader } from './MaterialReader';
import './masterStudio.css';

type Props={ownerId:string;language:'ru'|'en';onBack:()=>void;onAdventures:()=>void;onMaps:()=>void;onRules:()=>void;onCharacters:()=>void};
type Editor={id:string;head:number;doc:MaterialDocument;original:MaterialDocument|null;snapshot:Material['characterSnapshot']};
const fromMaterial=(m:Material):Editor=>{const doc=editableMaterial(m);return {id:m.id,head:m.revision,doc,original:doc,snapshot:m.characterSnapshot}};
const normalized=(d:MaterialDocument)=>({...d,...Object.fromEntries((['tags','goals','conditions','outcomes','actions'] as const).map(key=>[key,d[key].map(s=>s.trim()).filter(Boolean)]))});
export function MasterStudio({ownerId,language,onBack,onAdventures,onMaps,onRules,onCharacters}:Props) {
  const t:Localize=useCallback((ru,en)=>language==='ru'?ru:en,[language]);
  const [rows,setRows]=useState<MaterialRow[]>([]),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false);
  const [editor,setEditor]=useState<Editor|null>(null);
  const [kind,setKind]=useState<MaterialKind|'ALL'>('ALL'),[q,setQ]=useState(''),[folder,setFolder]=useState(''),[sort,setSort]=useState('recent');
  const [favorite,setFavorite]=useState(false),[archive,setArchive]=useState(false);
  const [notice,setNotice]=useState(''),[error,setError]=useState('');
  const [history,setHistory]=useState<{revision:number;createdAt:string;title:string}[]>([]);
  const [usage,setUsage]=useState<{id:string;revision:number;title:string}[]>([]);
  const [adventureUsage,setAdventureUsage]=useState<{id:string;revision:number;title:string;published:boolean}[]>([]);
  const [showInfo,setShowInfo]=useState(false);
  const duplicateId=useRef<string|null>(null);
  const [reading,setReading]=useState(false);
  const [view,setView]=useState('grid'),[recent,setRecent]=useState<string[]>([]),[adventures,setAdventures]=useState<{id:string;title:string;archived?:boolean}[]>([]);
  const [draftIds,setDraftIds]=useState<string[]>([]),[draftWarning,setDraftWarning]=useState(false);
  const scope='everdoor.master.'+ownerId+'.';
  const saved=(key:string)=>{try{return JSON.parse(sessionStorage.getItem(scope+key)??'null')}catch{return null}};
  const remember=(id:string)=>setRecent(old=>{const next=[id,...old.filter(i=>i!==id)].slice(0,8);try{sessionStorage.setItem(scope+'recent',JSON.stringify(next))}catch{}return next});
  const getDraft=(id:string):Editor|null=>{const d=saved('draft.'+id);return d&&d.id===id&&typeof d.head==='number'&&d.doc&&Array.isArray(d.doc.links)?d:null};
  const scanDrafts=()=>{try{setDraftIds(Object.keys(sessionStorage).filter(k=>k.startsWith(scope+'draft.')).map(k=>k.slice((scope+'draft.').length)))}catch{}};
  const dropDraft=(id:string)=>{try{sessionStorage.removeItem(scope+'draft.'+id)}catch{}scanDrafts()};
  const undo=useRef<MaterialDocument[]>([]),redo=useRef<MaterialDocument[]>([]);
  const clearUndo=()=>{undo.current=[];redo.current=[];setReading(false)};
  const dirty=!!editor && (editor.original===null ? !!editor.doc.title||!!editor.doc.publicText||!!editor.doc.gmNotes||!!undo.current.length : JSON.stringify(editor.original)!==JSON.stringify(editor.doc));
  const route=(id?:string)=>{const target='#master-studio'+(id?'/'+id:'');if(location.hash!==target)window.history.pushState(null,'',target)};
  useEffect(()=>{
    if(!editor)return;
    try{if(dirty)sessionStorage.setItem(scope+'draft.'+editor.id,JSON.stringify(editor));else sessionStorage.removeItem(scope+'draft.'+editor.id);setDraftWarning(false)}
    catch{setDraftWarning(true)}scanDrafts();
  },[editor,dirty,scope]);
  useEffect(()=>{
    setRecent(saved('recent')??[]);scanDrafts();
    let controller:AbortController|undefined;
    function readRoute(){
      controller?.abort();controller=new AbortController();const {signal}=controller;
      const match=/^#master-studio(?:\/([0-9a-f-]{36}))?$/.exec(location.hash);
      if(!match)return;
      setShowInfo(false);setError('');setNotice('');clearUndo();
      const id=match[1];if(!id){setEditor(null);return}
      const draft=getDraft(id);if(draft){setEditor(draft);setNotice(t('Восстановлен черновик этой вкладки.','Restored this tab’s draft.'));return}
      setEditor(null);
      void api<{material:Material}>(libraryPath+'/'+id,{signal}).then(({material})=>{if(!signal.aborted){setEditor(fromMaterial(material));remember(id)}})
        .catch(()=>{if(!signal.aborted)setError(t('Материал недоступен. Проверьте адрес и права доступа.','Material unavailable. Check the address and access.'))});
    }
    readRoute();window.addEventListener('hashchange',readRoute);window.addEventListener('popstate',readRoute);
    return ()=>{controller?.abort();window.removeEventListener('hashchange',readRoute);window.removeEventListener('popstate',readRoute)};
  },[ownerId,t]);
  useEffect(()=>{const c=new AbortController();void api<{projects:typeof adventures}>('/api/adventures',{signal:c.signal}).then(r=>{if(!c.signal.aborted)setAdventures(r.projects)}).catch(()=>{});return ()=>c.abort()},[]);
  const refresh=async()=>{const r=await api<{materials:MaterialRow[]}>(libraryPath);setRows(r.materials);setLoaded(true)};
  useEffect(()=>{const controller=new AbortController();void api<{materials:MaterialRow[]}>(libraryPath,{signal:controller.signal})
    .then(r=>{if(!controller.signal.aborted){setRows(r.materials);setLoaded(true)}})
    .catch(c=>{if(!controller.signal.aborted)setError(errorLabel(c,t))});return ()=>controller.abort()},[t]);
  useEffect(()=>{if(!dirty)return;const protect=(e:BeforeUnloadEvent)=>e.preventDefault();window.addEventListener('beforeunload',protect);return ()=>window.removeEventListener('beforeunload',protect)},[dirty]);
  const leave=()=>!dirty||window.confirm(draftWarning?t('Черновик не помещается в хранилище. Покинуть редактор?','Draft storage is full. Leave the editor?'):t('Покинуть редактор? Черновик останется в этой вкладке.','Leave the editor? Your draft stays in this tab.'));
  const close=()=>{if(leave()){route();clearUndo();setEditor(null);setShowInfo(false);setError('');setNotice('')}};
  const action=async(f:()=>Promise<void>)=>{if(busy)return;setBusy(true);setError('');setNotice('');try{await f()}catch(c){setError(errorLabel(c,t))}finally{setBusy(false)}};
  const select=(m:Material)=>{clearUndo();route(m.id);remember(m.id);setEditor(fromMaterial(m));setShowInfo(false);duplicateId.current=null};
  const open=(id:string)=>void action(async()=>{if(id===editor?.id&&dirty){
    if(!window.confirm(t('Заменить черновик актуальной версией с сервера?','Replace your draft with the current server version?')))return;
  }else if(!leave())return;const draft=getDraft(id);if(draft && editor?.id!==id){clearUndo();route(id);setEditor(draft);setShowInfo(false);setNotice(t('Восстановлен черновик.','Draft restored.'));return}select((await api<{material:Material}>(libraryPath+'/'+id)).material)});
  const create=(type:MaterialKind='LOCATION')=>{
    if(!leave())return;
    setError('');setNotice('');setShowInfo(false);duplicateId.current=null;
    const doc=materialDocumentSchema.parse({kind:type,title:t('Новый материал','New material')});doc.title='';
    const id=crypto.randomUUID();clearUndo();route(id);setEditor({id,head:0,doc,original:doc,snapshot:null});
  };
  const change=(patch:Partial<MaterialDocument>)=>{
    if(!editor)return;undo.current=[...undo.current.slice(-39),editor.doc];redo.current=[];
    setEditor({...editor,doc:{...editor.doc,...patch}});
  };
  const travel=(back:boolean)=>{
    if(!editor)return;const from=back?undo.current:redo.current,to=back?redo.current:undo.current;
    const doc=from.pop();if(doc){to.push(editor.doc);setEditor({...editor,doc})}
  };
  const save=async(d:MaterialDocument)=>{
    if(!editor)return;
    const result=materialDocumentSchema.safeParse(normalized(d));
    if(!result.success){setError(t('Проверьте название, длину полей и выбранные связи.','Check the title, field lengths and selected references.'));return;}
    const write=editor.head?{method:'PUT',body:JSON.stringify({expectedRevision:editor.head,document:result.data})}:{method:'POST',body:JSON.stringify({id:editor.id,document:result.data})};
    const {material}=await api<{material:Material}>(editor.head?libraryPath+'/'+editor.id:libraryPath,write);
    dropDraft(editor.id);select(material);await refresh();setNotice(t('Сохранена версия ','Saved version ')+material.revision);
  };
  const details=()=>void action(async()=>{
    if(!editor?.head)return;
    const base=libraryPath+'/'+editor.id;
    const [versions,references]=await Promise.all([api<{revisions:typeof history}>(base+'/revisions'),api<{materials:typeof usage;adventures:typeof adventureUsage}>(base+'/usage')]);
    setHistory(versions.revisions);setUsage(references.materials);setAdventureUsage(references.adventures);setShowInfo(true);
  });
  const result=rows.filter(v=>v.archived===archive&&(!favorite||v.favorite)&&(!folder||v.folder===folder)&&(kind==='ALL'||v.kind===kind)&&
    [v.title,v.folder,...v.tags].join(' ').toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()));
  if(sort==='title')result.sort((a,b)=>a.title.localeCompare(b.title,language));
  if(sort==='kind')result.sort((a,b)=>t(...labels[a.kind]).localeCompare(t(...labels[b.kind]),language));
  return <main className="master-studio" data-workspace-dirty={dirty} onKeyDown={e=>{
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'&&editor){e.preventDefault();void action(()=>save(editor.doc))}
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&editor){e.preventDefault();travel(!e.shiftKey)}
  }}>
    <nav className="ms-nav"><button onClick={()=>{if(leave())onBack()}}>← {t('Кампании','Campaigns')}</button><span> / </span>
      <button onClick={close}>Master Studio</button>{editor&&<><span> / </span><span>{t(...labels[editor.doc.kind])}</span></>}
    </nav>
    {error&&<p role="alert" className="ms-error">{error}</p>}{notice&&<p role="status" className="ms-notice">{notice}</p>}
    {editor?<article className="ms-editor" data-testid="master-material-editor">
      <header className="ms-editor-head"><div><p>{t(...labels[editor.doc.kind])}{editor.head>0&&' · v'+editor.head}</p>
        <h1 data-workspace-title data-workspace-id={editor.head?editor.id:undefined}>{editor.doc.title||t('Новый материал','New material')}</h1></div>
        <div className="ms-actions"><small>{draftWarning?t('Черновик доступен только в памяти','Draft in memory only'):dirty?t('Черновик в этой вкладке','Draft in this tab'):t('Все изменения сохранены','Changes saved')}</small>
          <button aria-pressed={reading} onClick={()=>setReading(!reading)}>{reading?t('Править материал','Edit material'):t('Читать карточку','Read dossier')}</button>
          <button disabled={!undo.current.length} onClick={()=>travel(true)}>{t('Отменить','Undo')}</button><button disabled={!redo.current.length} onClick={()=>travel(false)}>{t('Повторить','Redo')}</button><button onClick={close}>{t('К библиотеке','Back to library')}</button>
          <button className="button primary" disabled={busy||!editor.doc.title.trim()} onClick={()=>void action(()=>save(editor.doc))}>{t('Сохранить материал','Save material')}</button></div></header>
      {error&&dirty&&<button onClick={()=>void action(async()=>{
        const result=materialDocumentSchema.parse(normalized(editor.doc));
        const {material}=await api<{material:Material}>(libraryPath,{method:'POST',body:JSON.stringify({id:crypto.randomUUID(),document:{...result,title:result.title.slice(0,100)+t(' (копия)',' (copy)')}})});
        select(material);await refresh();
      })}>{t('Сохранить черновик отдельной копией','Save draft as a separate copy')}</button>}
      {reading?<MaterialReader doc={editor.doc} rows={rows} t={t}/>:<form className="ms-form" onSubmit={e=>{e.preventDefault();void action(()=>save(editor.doc))}}><fieldset disabled={busy}>
        <div className="ms-two"><label>{t('Название','Title')}<input autoFocus maxLength={120} required value={editor.doc.title} onChange={e=>change({title:e.target.value})}/></label>
          <label>{t('Тип материала','Material type')}<select aria-label={t('Тип материала','Material type')} disabled={!!editor.head} value={editor.doc.kind} onChange={e=>change({kind:e.target.value as MaterialKind,placements:[],characterPin:null,coverImage:null})}>
            {Object.entries(labels).map(([v,n])=><option key={v} value={v}>{t(...n)}</option>)}</select></label></div>
        <MaterialFields key={editor.id} id={editor.id} document={editor.doc} rows={rows} change={change} t={t} report={setError} snapshot={editor.snapshot}/>
      </fieldset></form>}
      {editor.head>0&&<footer className="ms-actions"><button disabled={busy} onClick={details}>{t('История и использование','History and usage')}</button>
        <button disabled={busy||dirty} onClick={()=>void action(async()=>{
          duplicateId.current??=crypto.randomUUID();const copy=await api<{material:Material}>(libraryPath+'/'+editor.id+'/duplicate',{method:'POST',body:JSON.stringify({id:duplicateId.current,revision:editor.head,title:editor.doc.title.slice(0,104)+t(' (копия)',' (copy)')})});
          select(copy.material);await refresh();
        })}>{t('Дублировать','Duplicate')}</button>
        <button disabled={busy||dirty} onClick={()=>void action(()=>save({...editor.doc,archived:!editor.doc.archived}))}>{editor.doc.archived?t('Восстановить из архива','Restore from archive'):t('В архив','Archive')}</button>
        <button disabled={busy} onClick={()=>open(editor.id)}>{t('Открыть актуальную версию','Open latest version')}</button>
      </footer>}
      {showInfo&&<aside className="ms-history"><div><h3>{t('История версий','Version history')}</h3>{history.map(v=><button key={v.revision} disabled={busy} onClick={()=>void action(async()=>{
        if(!leave())return;
        const {material}=await api<{material:Material}>(libraryPath+'/'+editor.id+'/revisions/'+v.revision);setEditor({...editor,doc:editableMaterial(material),snapshot:material.characterSnapshot});
        setNotice(t('Открыта версия ','Viewing version ')+v.revision+t('. Сохранение создаст новую ревизию.','. Saving creates a new revision.'));
      })}>v{v.revision} · {new Date(v.createdAt).toLocaleDateString(language)} · {v.title}</button>)}</div>
        <div><h3>{t('Использование','Used by')}</h3>{usage.map(r=><button key={r.id} onClick={()=>open(r.id)}>{r.title} · v{r.revision}</button>)}
          {adventureUsage.map(r=><p key={r.id+r.revision+String(r.published)}><a href={'#adventures/'+r.id}>{r.title} ↗</a> · v{r.revision} · {r.published?t('Публикация','Published'):t('Проект','Project')}</p>)}
          {!usage.length&&!adventureUsage.length&&<p>{t('Ссылок на материал пока нет.','No references yet.')}</p>}</div></aside>}
    </article>:<>
      <header className="ms-hero"><div><h1>{t('Мастерская ведущего','Master Studio')}</h1>
        <p>{t('Личные материалы и подготовка приключений','Your materials and adventures')}</p>
        <div className="ms-actions">{(draftIds[0]||recent.find(id=>rows.some(r=>r.id===id)))&&<button onClick={()=>open((draftIds[0]??recent.find(id=>rows.some(r=>r.id===id)))!)}>{t('Продолжить работу','Continue work')} →</button>}<button className="button primary" onClick={()=>create(kind==='ALL'?'LOCATION':kind)}>{t('Создать материал','Create material')}</button>
          <button onClick={onAdventures}>{t('Конструктор приключений','Adventure Builder')} →</button></div></div></header>
      <div className="ms-workspace"><aside className="ms-shelf"><h2>{t('Мастерские','Studios')}</h2>
        <button onClick={onMaps}>Map Studio <span>↗</span></button><button onClick={onCharacters}>Character Studio <span>↗</span></button>
        <button onClick={onRules}>Ruleset Library <span>↗</span></button><button onClick={onAdventures}>Adventure Builder <span>↗</span></button>
        {adventures.filter(a=>!a.archived).slice(0,3).map(a=><a className="ms-side-link" key={a.id} href={'#adventures/'+a.id}>{a.title} ↗</a>)}
        <h2>{t('Категории','Categories')}</h2><button aria-pressed={kind==='ALL'} onClick={()=>setKind('ALL')}>{t('Все материалы','All materials')}</button>
        {Object.entries(labels).map(([v,n])=><button key={v} aria-pressed={kind===v} onClick={()=>setKind(v as MaterialKind)}>{t(...n)}<span>{rows.filter(r=>r.kind===v&&r.archived===archive).length}</span></button>)}</aside>
        <section className="ms-list">{!!(recent.length||draftIds.length)&&<div className="ms-recent"><strong>{t('Недавние','Recently opened')}</strong>
          {[...new Set([...draftIds,...recent])].slice(0,5).map(id=>{const draft=getDraft(id),row=rows.find(r=>r.id===id);return (row||draft)&&<button key={id} onClick={()=>open(id)}>{draft?'✎ ':''}{draft?.doc.title||row?.title||t('Черновик','Draft')}</button>})}</div>}
          <header><h2>{t('Личная библиотека','Personal library')}</h2><div className="ms-actions">{([['grid','Карточки','Cards'],['list','Список','List'],['detail','Подробно','Details']] as const).map(([v,ru,en])=><button key={v} aria-pressed={view===v} onClick={()=>setView(v)}>{t(ru,en)}</button>)}<span>{result.length}</span></div></header>
          <div className="ms-toolbar"><input aria-label={t('Поиск материалов','Search materials')} placeholder={t('Поиск по названию или тегу','Search by title or tag')} value={q} onChange={e=>setQ(e.target.value)}/>
            <select aria-label={t('Папка','Folder')} value={folder} onChange={e=>setFolder(e.target.value)}><option value="">{t('Все папки','All folders')}</option>
              {[...new Set(rows.map(r=>r.folder).filter(Boolean))].sort().map(v=><option key={v}>{v}</option>)}</select>
            <select aria-label={t('Сортировка','Sort')} value={sort} onChange={e=>setSort(e.target.value)}><option value="recent">{t('Недавно изменённые','Recently edited')}</option><option value="title">{t('Название','Title')}</option><option value="kind">{t('Тип','Type')}</option></select>
            <button aria-pressed={favorite} onClick={()=>setFavorite(!favorite)}>☆ {t('Избранное','Favorites')}</button><button aria-pressed={archive} onClick={()=>setArchive(!archive)}>{t('Архив','Archive')}</button></div>
          <LibraryCards rows={rows} results={result} view={view} t={t} open={open} busy={busy} refresh={refresh} report={setError}/>
          {!result.length&&<div className="ms-empty"><p>{loaded?t('Материалов по этому выбору пока нет.','No materials in this selection yet.'):t('Загрузка библиотеки…','Loading library…')}</p>
          </div>}
        </section></div></>}
  </main>
}
