import { useCallback, useEffect, useRef, useState } from 'react';
import { editableMaterial, materialDocumentSchema, materialKinds, type Material, type MaterialDocument, type MaterialKind, type MaterialRow } from '@nri/contracts/master-studio';
import { api } from '../../services/api';
import { errorLabel, labels, libraryPath, symbols, type Localize } from './materialLabels';
import { MaterialFields } from './MaterialFields';
import './masterStudio.css';

type Props={language:'ru'|'en';onBack:()=>void;onAdventures:()=>void;onMaps:()=>void;onRules:()=>void;onCharacters:()=>void};
type Editor={id:string;head:number;doc:MaterialDocument;original:MaterialDocument|null;snapshot:Material['characterSnapshot']};
const fromMaterial=(m:Material):Editor=>{const doc=editableMaterial(m);return {id:m.id,head:m.revision,doc,original:doc,snapshot:m.characterSnapshot}};
const normalized=(d:MaterialDocument)=>({...d,...Object.fromEntries((['tags','goals','conditions','outcomes','actions'] as const).map(key=>[key,d[key].map(s=>s.trim()).filter(Boolean)]))});
export function MasterStudio({language,onBack,onAdventures,onMaps,onRules,onCharacters}:Props) {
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
  const dirty=!!editor && (editor.original===null ? !!editor.doc.title||!!editor.doc.publicText||!!editor.doc.gmNotes||!!editor.doc.mapPins.length||!!editor.doc.links.length : JSON.stringify(editor.original)!==JSON.stringify(editor.doc));
  const refresh=async()=>{const r=await api<{materials:MaterialRow[]}>(libraryPath);setRows(r.materials);setLoaded(true)};
  useEffect(()=>{const controller=new AbortController();void api<{materials:MaterialRow[]}>(libraryPath,{signal:controller.signal})
    .then(r=>{if(!controller.signal.aborted){setRows(r.materials);setLoaded(true)}})
    .catch(c=>{if(!controller.signal.aborted)setError(errorLabel(c,t))});return ()=>controller.abort()},[t]);
  useEffect(()=>{if(!dirty)return;const protect=(e:BeforeUnloadEvent)=>e.preventDefault();window.addEventListener('beforeunload',protect);return ()=>window.removeEventListener('beforeunload',protect)},[dirty]);
  const leave=()=>!dirty||window.confirm(t('Выйти без сохранения изменений?','Discard unsaved changes?'));
  const close=()=>{if(leave()){setEditor(null);setShowInfo(false);setError('');setNotice('')}};
  const action=async(f:()=>Promise<void>)=>{if(busy)return;setBusy(true);setError('');setNotice('');try{await f()}catch(c){setError(errorLabel(c,t))}finally{setBusy(false)}};
  const select=(m:Material)=>{setEditor(fromMaterial(m));setShowInfo(false);duplicateId.current=null};
  const open=(id:string)=>void action(async()=>{if(!leave())return;select((await api<{material:Material}>(libraryPath+'/'+id)).material)});
  const create=(type:MaterialKind='LOCATION')=>{
    if(!leave())return;
    setError('');setNotice('');setShowInfo(false);duplicateId.current=null;
    const doc=materialDocumentSchema.parse({kind:type,title:t('Новый материал','New material')});doc.title='';
    setEditor({id:crypto.randomUUID(),head:0,doc,original:null,snapshot:null});
  };
  const change=(patch:Partial<MaterialDocument>)=>setEditor(e=>e?{...e,doc:{...e.doc,...patch}}:null);
  const save=async(d:MaterialDocument)=>{
    if(!editor)return;
    const result=materialDocumentSchema.safeParse(normalized(d));
    if(!result.success){setError(t('Проверьте название, длину полей и выбранные связи.','Check the title, field lengths and selected references.'));return;}
    const write=editor.head?{method:'PUT',body:JSON.stringify({expectedRevision:editor.head,document:result.data})}:{method:'POST',body:JSON.stringify({id:editor.id,document:result.data})};
    const {material}=await api<{material:Material}>(editor.head?libraryPath+'/'+editor.id:libraryPath,write);
    select(material);await refresh();setNotice(t('Сохранена версия ','Saved version ')+material.revision);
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
  return <main className="master-studio">
    <nav className="ms-nav"><button onClick={()=>{if(leave())onBack()}}>← {t('Кампании','Campaigns')}</button><span> / </span>
      <button onClick={close}>Master Studio</button>{editor&&<><span> / </span><span>{t(...labels[editor.doc.kind])}</span></>}
    </nav>
    {error&&<p role="alert" className="ms-error">{error}</p>}{notice&&<p role="status" className="ms-notice">{notice}</p>}
    {editor?<article className="ms-editor" data-testid="master-material-editor">
      <header className="ms-editor-head"><div><p>{t(...labels[editor.doc.kind])}{editor.head>0&&' · v'+editor.head}</p>
        <h1>{editor.doc.title||t('Новый материал','New material')}</h1></div>
        <div className="ms-actions"><button onClick={close}>{t('К библиотеке','Back to library')}</button>
          <button className="button primary" disabled={busy||!editor.doc.title.trim()} onClick={()=>void action(()=>save(editor.doc))}>{t('Сохранить материал','Save material')}</button></div></header>
      <form className="ms-form" onSubmit={e=>{e.preventDefault();void action(()=>save(editor.doc))}}><fieldset disabled={busy}>
        <div className="ms-two"><label>{t('Название','Title')}<input autoFocus maxLength={120} required value={editor.doc.title} onChange={e=>change({title:e.target.value})}/></label>
          <label>{t('Тип материала','Material type')}<select aria-label={t('Тип материала','Material type')} disabled={!!editor.head} value={editor.doc.kind} onChange={e=>change({kind:e.target.value as MaterialKind,placements:[],characterPin:null})}>
            {Object.entries(labels).map(([v,n])=><option key={v} value={v}>{t(...n)}</option>)}</select></label></div>
        <MaterialFields key={editor.id} id={editor.id} document={editor.doc} rows={rows} change={change} t={t} report={setError} snapshot={editor.snapshot}/>
      </fieldset></form>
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
          {adventureUsage.map(r=><p key={r.id+r.revision+String(r.published)}>{r.title} · v{r.revision} · {r.published?t('Публикация','Published'):t('Проект','Project')}</p>)}
          {!usage.length&&!adventureUsage.length&&<p>{t('Ссылок на материал пока нет.','No references yet.')}</p>}</div></aside>}
    </article>:<>
      <header className="ms-hero"><div><h1>{t('Мастерская ведущего','Master Studio')}</h1>
        <p>{t('Личные материалы и подготовка приключений','Your materials and adventures')}</p>
        <div className="ms-actions"><button className="button primary" onClick={()=>create(kind==='ALL'?'LOCATION':kind)}>{t('Создать материал','Create material')}</button>
          <button onClick={onAdventures}>{t('Конструктор приключений','Adventure Builder')} →</button></div></div></header>
      <div className="ms-workspace"><aside className="ms-shelf"><h2>{t('Мастерские','Studios')}</h2>
        <button onClick={onMaps}>Map Studio <span>↗</span></button><button onClick={onCharacters}>Character Studio <span>↗</span></button>
        <button onClick={onRules}>Ruleset Library <span>↗</span></button><button onClick={onAdventures}>Adventure Builder <span>↗</span></button>
        <h2>{t('Категории','Categories')}</h2><button aria-pressed={kind==='ALL'} onClick={()=>setKind('ALL')}>{t('Все материалы','All materials')}</button>
        {Object.entries(labels).map(([v,n])=><button key={v} aria-pressed={kind===v} onClick={()=>setKind(v as MaterialKind)}>{t(...n)}<span>{rows.filter(r=>r.kind===v&&r.archived===archive).length}</span></button>)}</aside>
        <section className="ms-list"><header><h2>{t('Личная библиотека','Personal library')}</h2><span>{result.length}</span></header>
          <div className="ms-toolbar"><input aria-label={t('Поиск материалов','Search materials')} placeholder={t('Поиск по названию или тегу','Search by title or tag')} value={q} onChange={e=>setQ(e.target.value)}/>
            <select aria-label={t('Папка','Folder')} value={folder} onChange={e=>setFolder(e.target.value)}><option value="">{t('Все папки','All folders')}</option>
              {[...new Set(rows.map(r=>r.folder).filter(Boolean))].sort().map(v=><option key={v}>{v}</option>)}</select>
            <select aria-label={t('Сортировка','Sort')} value={sort} onChange={e=>setSort(e.target.value)}><option value="recent">{t('Недавно изменённые','Recently edited')}</option><option value="title">{t('Название','Title')}</option><option value="kind">{t('Тип','Type')}</option></select>
            <button aria-pressed={favorite} onClick={()=>setFavorite(!favorite)}>☆ {t('Избранное','Favorites')}</button><button aria-pressed={archive} onClick={()=>setArchive(!archive)}>{t('Архив','Archive')}</button></div>
          <div className="ms-grid">{result.map(r=><button key={r.id} className="ms-card" onClick={()=>open(r.id)} disabled={busy}>
            {r.hasImage?<img src={libraryPath+'/'+r.id+'/image?v='+r.revision} loading="lazy" alt=""/>:r.mapPreview?<img src={libraryPath+'/'+r.id+'/thumbnail?v='+r.revision} loading="lazy" alt=""/>:<span className={'ms-symbol kind-'+r.kind}>{symbols[r.kind]}</span>}
            <span className="ms-card-text"><small>{t(...labels[r.kind])} · v{r.revision}{r.favorite?' ★':''}</small><strong>{r.title}</strong>
              {(r.folder||r.tags.length>0)&&<span>{[r.folder,...r.tags.map(tag=>'#'+tag)].filter(Boolean).join(' · ')}</span>}</span></button>)}</div>
          {!result.length&&<div className="ms-empty"><p>{loaded?t('Материалов по этому выбору пока нет.','No materials in this selection yet.'):t('Загрузка библиотеки…','Loading library…')}</p>
          </div>}
        </section></div></>}
  </main>
}
