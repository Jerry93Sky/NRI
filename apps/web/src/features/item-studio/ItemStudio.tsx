import {useEffect,useRef,useState} from 'react';
import {blankItem,itemArtIds,itemArtUrl,itemDocumentSchema,type ItemDocument,type ItemRecord} from '@nri/contracts/item-studio';
import {api} from '../../services/api';
import {raster} from '../map-studio/ResourceLibrary';
import {translator,type Language} from '../rules/rulesUi';
import {ItemActions,ItemMechanics,type PolicyView} from './ItemFields';
import './itemStudio.css';

type Edition=PolicyView & {key:string;examples:ItemDocument[]};
const path='/api/item-studio/definitions',examples='/api/item-studio/examples';
const tabs=['details','mechanics','actions','versions'] as const;
const artNames={en:['Lantern','Cordial','Sextant','Key','Satchel','Chimes'],ru:['Фонарь','Кордиал','Секстант','Ключ','Сумка','Куранты']};

export function ItemStudio({language}:{language:Language}){
  const t=translator(language);
  const [items,setItems]=useState<ItemRecord[]>([]),[editions,setEditions]=useState<Edition[]>([]),[own,setOwn]=useState<PolicyView[]>([]);
  const [current,setCurrent]=useState<ItemRecord|null>(null),[doc,setDoc]=useState<ItemDocument|null>(null);
  const [tab,setTab]=useState<typeof tabs[number]>('details'),[q,setQ]=useState(''),[mode,setMode]=useState('library'),[folder,setFolder]=useState('');
  const [busy,setBusy]=useState(false),[ready,setReady]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
  const [adding,setAdding]=useState(false),[conflict,setConflict]=useState(false),[old,setOld]=useState<{revision:number;document:ItemDocument}|null>(null);
  const draftId=useRef(''),active=useRef(true);
  const dirty=!!doc&&(!current||JSON.stringify(doc)!==JSON.stringify(current.document));
  const sources=[...editions,...own],view=sources.find(p=>p.pin.digest===doc?.rulesPin?.digest);
  const art=artNames[language];
  function select(row:ItemRecord){setCurrent(row);setDoc(row.document);setOld(null);setAdding(false);setConflict(false);}
  const refresh=async()=>{const r=await api<{items:ItemRecord[]}>(path);if(active.current)setItems(r.items);return r.items;};
  useEffect(()=>{
    active.current=true;let valid=true;
    Promise.all([api<{items:ItemRecord[]}>(path),api<{editions:Edition[];personal:PolicyView[]}>(examples+'?language='+language)])
      .then(([rs,s])=>{if(valid){setItems(rs.items);setEditions(s.editions);setOwn(s.personal);setReady(true);}})
      .catch(()=>{if(valid)setError(t('Could not load the item library.','Не удалось загрузить библиотеку предметов.'));});
    return()=>{valid=false;active.current=false;};
  },[language]);
  useEffect(()=>{
    if(!dirty)return;
    const prevent=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};
    window.addEventListener('beforeunload',prevent);return()=>window.removeEventListener('beforeunload',prevent);
  },[dirty]);
  const leave=()=>!dirty||window.confirm(t('Discard unsaved changes?','Отменить несохранённые изменения?'));
  function clear(){setError('');setMessage('');setConflict(false);}
  function choose(row:ItemRecord){if(!leave())return;clear();select(row);setTab('details');}
  function start(copy?:ItemDocument){
    if(!copy&&!leave())return;
    clear();draftId.current=crypto.randomUUID();setCurrent(null);setAdding(true);setOld(null);setTab('details');
    setDoc(copy?{...structuredClone(copy),title:(copy.title+' · '+t('copy','копия')).slice(0,80)}:blankItem(t('New field item','Новый предмет экспедиции')));
  }
  function change(patch:Partial<ItemDocument>){if(doc){setDoc({...doc,...patch});setMessage('');setOld(null);}}
  async function act(work:()=>Promise<void>){
    if(busy)return;setBusy(true);setError('');setMessage('');
    try{await work();}catch(e){if(!active.current)return;const code=(e as Error).message;
      setConflict(code==='REVISION_CONFLICT');
      setError(code==='REVISION_CONFLICT'?t('A newer revision exists. Reload it or save your work as a copy.','Появилась новая ревизия. Откройте её или сохраните свою работу копией.'):
        code==='ITEM_POLICY_MISMATCH'?t('Check slots, properties and action costs against this rules edition.','Проверьте слоты, свойства и стоимость действий в выбранных правилах.'):
        t('The change could not be saved. Check the fields and retry.','Изменение не сохранено. Проверьте поля и повторите.'));
    }finally{if(active.current)setBusy(false);}
  }
  async function save():Promise<ItemRecord>{
    if(!doc)throw Error('INVALID');
    if(!dirty&&current)return current;
    const result=await api<{item:ItemRecord}>(current?path+'/'+current.id:path,{method:current?'PUT':'POST',
      body:JSON.stringify(current?{expectedRevision:current.revision,document:doc}:{id:draftId.current,document:doc})});
    select(result.item);await refresh();return result.item;
  }
  async function mark(patch:{archived?:boolean;favorite?:boolean}){
    if(!current||!leave())return;
    const r=await api<{item:ItemRecord}>(path+'/'+current.id,{method:'PATCH',body:JSON.stringify({expectedRevision:current.revision,...patch})});
    select(r.item);await refresh();if(patch.archived!==undefined)setMode(patch.archived?'archive':'library');
  }
  async function install(key:string){
    if(!leave())return;
    const result=await api<{ids:string[]}>(examples+'/'+key,{method:'POST',body:JSON.stringify({language})});
    const rows=await refresh();const first=rows.find(i=>i.id===result.ids[0]);if(first)select(first);
    setTab('details');setMode('library');setQ('');setFolder('');
    setMessage(t('Four published items are ready in your library.','В библиотеке готовы четыре опубликованных предмета.'));
  }
  const visible=items.filter(i=>(mode==='archive'?i.archived:!i.archived)&&(mode!=='favorites'||i.favorite)
    &&(!folder||folder===i.document.folder)&&[i.document.title,i.document.category,...i.document.tags].join(' ').toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()));
  const saved=current?.published.includes(current.revision)&&!dirty;
  const valid=doc&&itemDocumentSchema.safeParse(doc).success;
  const readonly=!!current?.archived;
  const preview=old?.document??doc;
  const previewView=sources.find(s=>s.pin.digest===preview?.rulesPin?.digest);
  const names={details:t('Details','Описание'),mechanics:t('Mechanics','Механика'),actions:t('Actions','Действия'),versions:t('Versions','Версии')};
  function switchRules(digest:string){
    if(!doc)return;
    const source=sources.find(s=>s.pin.digest===digest);
    if(doc.rulesPin&&!window.confirm(t('Replace rule-bound fields for this edition?','Заменить связанные с правилами поля для этого издания?')))return;
    change({rulesPin:source?.pin??null,category:source?.policy.categories[0]?.id??'keepsake',slots:[],modifiers:[],equippedStates:[],actions:[],properties:{},price:null,weight:null,weightCapacity:null});
  }
  return <main className="item-studio" aria-label={t('Item Studio','Мастерская предметов')}>
    <header className="is-heading"><div><h1>{t('Item Studio','Мастерская предметов')}</h1>
      <p>{t('Author items for your table. Publish an edition to place it in a campaign.','Готовьте предметы для игры. Опубликуйте версию, чтобы выдать её в кампании.')}</p></div>
      <button className="primary" disabled={busy} onClick={()=>start()}>{t('New item','Новый предмет')}</button></header>
    {error&&<div role="alert" className="is-notice">{error} {conflict&&current&&<><button onClick={()=>void act(async()=>select((await api<{item:ItemRecord}>(path+'/'+current.id)).item))}>{t('Reload revision','Загрузить ревизию')}</button>
      <button onClick={()=>doc&&start(doc)}>{t('Keep as copy','Оставить копию')}</button></>}</div>}
    {message&&<p role="status" className="is-status">{message}</p>}
    <div className="is-workbench">
      <aside className="is-shelf" aria-label={t('Item library','Библиотека предметов')}>
        <h2>{t('Library','Библиотека')} <small>{items.filter(i=>!i.archived).length}</small></h2>
        <input type="search" aria-label={t('Search items','Поиск предметов')} placeholder={t('Search items or tags','Найти предмет или тег')} value={q} onChange={e=>setQ(e.target.value)}/>
        <div className="is-filters"><select aria-label={t('Library view','Вид библиотеки')} value={mode} onChange={e=>setMode(e.target.value)}>
          <option value="library">{t('All items','Все предметы')}</option><option value="favorites">{t('Favorites','Избранное')}</option><option value="archive">{t('Archive','Архив')}</option></select>
          <select aria-label={t('Item folder','Папка предметов')} value={folder} onChange={e=>setFolder(e.target.value)}><option value="">{t('All folders','Все папки')}</option>
            {[...new Set(items.map(i=>i.document.folder).filter(Boolean))].sort().map(f=><option key={f}>{f}</option>)}</select></div>
        <div className="is-entries">{visible.map(i=><button key={i.id} disabled={busy} aria-pressed={i.id===current?.id} onClick={()=>choose(i)}>
          <img alt="" src={itemArtUrl(i.document)}/><span><strong>{i.document.title}</strong><small>{i.document.folder||i.document.category} · r{i.revision}</small></span>{i.favorite&&<span aria-label={t('Favorite','Избранное')}>★</span>}
        </button>)}</div>
        {ready&&!visible.length&&<p>{t('No matching items.','Подходящих предметов нет.')}</p>}
      </aside>
      {!doc?<section className="is-collections"><h2>{t('Expedition collections','Коллекции экспедиции')}</h2>
        <p>{t('Add an editable collection with a working instrument, supply, keepsake and container.','Добавьте редактируемую коллекцию с инструментом, расходником, сюжетной находкой и сумкой.')}</p>
        <div>{editions.map(e=><article key={e.key}><img alt="" src={itemArtUrl(e.examples[0]!)}/><div><h3>{e.name}</h3><p>{e.examples.slice(0,2).map(d=>d.title).join(' · ')}</p>
          <button disabled={busy} onClick={()=>void act(()=>install(e.key))}>{t('Install','Добавить')} {e.name}</button></div></article>)}</div>
      </section>:<div className="is-editor-layout"><section className="is-editor">
        <div className="is-document-head"><strong>{current?'r'+current.revision:t('Draft','Черновик')}</strong><span>{readonly?t('Archived','В архиве'):dirty?t('Unsaved changes','Есть изменения'):saved?t('Published','Опубликовано'):t('Saved draft','Черновик сохранён')}</span></div>
        <nav className="is-tabs" aria-label={t('Item editor sections','Разделы редактора предметов')}>{tabs.map(k=><button key={k} aria-current={k===tab?'page':undefined} onClick={()=>{setTab(k);setOld(null);}}>{names[k]}</button>)}</nav>
        <fieldset className="is-body" disabled={busy||readonly&&tab!=='versions'}>
          {tab==='details'&&<div className="is-fields"><label>{t('Item name','Название предмета')}<input maxLength={80} value={doc.title} onChange={e=>change({title:e.target.value})}/></label>
            <label>{t('Description','Описание предмета')}<textarea rows={3} maxLength={2000} value={doc.description} onChange={e=>change({description:e.target.value})}/></label>
            <div className="is-pair"><label>{t('Rules edition','Издание правил')}<select value={doc.rulesPin?.digest??''} onChange={e=>switchRules(e.target.value)}><option value="">{t('System-neutral','Без системы')}</option>
              {sources.map(s=><option key={s.pin.digest} value={s.pin.digest}>{s.name} · {s.pin.version}</option>)}</select></label>
              <label>{t('Type','Тип')}{view?<select value={doc.category} onChange={e=>change({category:e.target.value})}>{view.policy.categories.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select>:
                <input maxLength={48} value={doc.category} onChange={e=>change({category:e.target.value})}/>}</label></div>
            <div className="is-pair"><label>{t('Folder','Папка')}<input maxLength={80} value={doc.folder} onChange={e=>change({folder:e.target.value})}/></label>
              <label>{t('Tags (comma separated)','Теги через запятую')}<input key={(current?.id??draftId.current)+'tags'} defaultValue={doc.tags.join(', ')} maxLength={400} onBlur={e=>change({tags:e.target.value.split(',').map(s=>s.trim()).filter(Boolean).slice(0,12)})}/></label></div>
            <fieldset><legend>{t('Artwork','Иллюстрация')}</legend><div className="is-swatches">{itemArtIds.map((id,i)=><button key={id} type="button" aria-label={art[i]} title={art[i]} aria-pressed={!doc.image&&doc.art===id}
              onClick={()=>change({art:id,image:null})}><img alt="" src={itemArtUrl({art:id,image:null})}/></button>)}</div>
              <label>{t('Upload artwork','Загрузить изображение')}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={async e=>{
                const input=e.currentTarget,file=input.files?.[0];if(!file)return;try{change({image:await raster(file)});}catch{setError(t('Choose a PNG, JPEG or WebP under 6 MiB.','Выберите PNG, JPEG или WebP до 6 МиБ.'));}input.value='';
              }}/></label></fieldset>
          </div>}
          {tab==='mechanics'&&<ItemMechanics doc={doc} view={view} change={change} t={t}/>}
          {tab==='actions'&&<ItemActions doc={doc} view={view} change={change} t={t}/>}
          {tab==='versions'&&<div className="is-fields"><h3>{t('Published revisions','Опубликованные ревизии')}</h3>
            {!current?.published.length&&<p>{t('The first publication will appear here.','Здесь появится первая опубликованная версия.')}</p>}
            {current?.published.map(n=><button key={n} aria-pressed={old?.revision===n} onClick={()=>void act(async()=>{const r=await api<{document:ItemDocument}>(path+'/'+current.id+'/revisions/'+n);setOld({revision:n,document:r.document});})}>{t('Preview revision','Смотреть ревизию')} {n}</button>)}
            {old&&<button onClick={()=>start(old.document)}>{t('Copy this revision','Копировать эту версию')}</button>}
          </div>}
        </fieldset>
        <div className="is-tools"><button disabled={busy||!valid||readonly||!dirty} onClick={()=>void act(async()=>{await save();setMessage(t('Draft saved.','Черновик сохранён.'));})}>{t('Save draft','Сохранить черновик')}</button>
          <button className="primary" disabled={busy||!valid||readonly||!!saved} onClick={()=>void act(async()=>{
            const latest=await save();const r=await api<{item:ItemRecord}>(path+'/'+latest.id+'/publish',{method:'POST',body:JSON.stringify({expectedRevision:latest.revision})});select(r.item);await refresh();setMessage(t('Published revision','Опубликована ревизия')+' '+latest.revision);
          })}>{t('Publish revision','Опубликовать версию')}</button>
          <button disabled={busy} onClick={()=>start(doc)}>{t('Duplicate','Дублировать')}</button>
          {current&&<><button disabled={busy} aria-pressed={current.favorite} onClick={()=>void act(()=>mark({favorite:!current.favorite}))}>{t('Favorite','Избранное')}</button>
            <button disabled={busy} onClick={()=>void act(()=>mark({archived:!current.archived}))}>{current.archived?t('Restore','Восстановить'):t('Archive item','В архив')}</button></>}
          <button disabled={busy} onClick={()=>{if(leave()){setDoc(null);setCurrent(null);setAdding(false);clear();}}}>{t('Collections','Коллекции')}</button></div>
        {!valid&&<p role="status">{t('Complete required fields and check numeric limits.','Заполните обязательные поля и проверьте числовые ограничения.')}</p>}
      </section>{preview&&<aside className="is-preview" aria-label={t('Item preview','Предпросмотр предмета')}>
        <figure><img alt={preview.title} src={itemArtUrl(preview)}/></figure><div>
          <small>{old?'r'+old.revision+' · ':''}{previewView?.name??t('System-neutral','Без системы')}</small><h2>{preview.title||'—'}</h2><p>{preview.description}</p>
          <dl>{[[t('Type','Тип'),previewView?.policy.categories.find(c=>c.id===preview.category)?.label??preview.category],
            [t('Quantity','Количество'),preview.defaultQuantity],[t('Slots','Слоты'),preview.slots.map(id=>previewView?.policy.slots.find(s=>s.id===id)?.label??id).join(', ')],
            [t('Charges','Заряды'),preview.maxCharges],[t('Durability','Прочность'),preview.maxDurability],[t('Capacity','Вместимость'),preview.containerCapacity],
            [t('Price','Цена'),preview.price?preview.price.amount+' '+(previewView?.fields.find(f=>f.id===preview.price!.currency)?.label??preview.price.currency):null],
            ...preview.modifiers.map(m=>[previewView?.fields.find(f=>f.id===m.fieldId)?.label??m.fieldId,(m.amount>0?'+':'')+m.amount]),
            ...Object.entries(preview.properties).map(([id,v])=>[previewView?.policy.properties.find(f=>f.id===id)?.label??id,v]),
          ].map(([label,v],i)=>v!==null&&v!==''&&<div key={i}><dt>{label}</dt><dd>{v}</dd></div>)}</dl>
          {preview.actions.map(a=><p key={a.id}><strong>{a.label}</strong>{a.chargeCost>0?' · '+a.chargeCost+' '+t('charge','заряд'):''}</p>)}
        </div></aside>}</div>}
    </div>
    {!ready&&!error&&<p role="status">{t('Loading items…','Загрузка предметов…')}</p>}
    {adding&&<span className="sr-only">{t('New definition','Новое определение')}</span>}
  </main>;
}
