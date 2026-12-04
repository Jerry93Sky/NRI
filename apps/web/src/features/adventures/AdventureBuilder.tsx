import { useEffect,useMemo,useRef,useState } from 'react';
import { blankAdventure,createAdventureNode,removeAdventureNode,adventureLimits,adventureDocumentSchema,adventureDraftSchema,coverNames,
  type AdventureDocument,type AdventureProject,type AdventureCard,type AdventureNode } from '@nri/contracts/adventures';
import type {MaterialRow} from '@nri/contracts/master-studio';
import type {MapProjectRow} from '@nri/contracts/map-studio';
import type {CharacterPackagePin} from '@nri/contracts/characters';
import {api} from '../../services/api';
import {AdventureGraph,type GraphAction} from './AdventureGraph';
import {assetKind,fragment,materialArt,nodeKindName,pasteNodes,type Point,type StoryAsset,type StorySelection,type Translate} from './graphModel';
import {AdventureLibrary} from './AdventureLibrary';
import {VersionCompare} from './VersionCompare';
import {PinnedTitle} from './PinnedTitle';
import {adventureDraftStore} from './adventureDraft';
import {NodeInspector} from './NodeInspector';
import './adventures.css';

const base='/api/adventures';
const covers:Record<AdventureDocument['cover'],string>={caravan:'/art/caravan-road.webp',cartographer:'/everdoor/cartographer-table.webp',ember:'/everdoor/ember-journal.webp',tide:'/everdoor/tide-journal.webp',hearth:'/everdoor/hearth.webp'};
type Props={language:'ru'|'en';ownerId:string;onBack:()=>void;onCampaign:(campaignId:string)=>void};
const currentId=()=>/^#adventures\/([\da-f-]{36})(?:\?|$)/i.exec(window.location.hash)?.[1]??null;
const historicalRevision=()=>{const value=new URLSearchParams(window.location.hash.split('?')[1]??'').get('revision');return value===null?null:Number(value);};
const post=(body:unknown)=>({method:'POST',body:JSON.stringify(body)});
const copyDocument=(doc:AdventureDocument,t:Translate)=>({...doc,title:doc.title.slice(0,90)+t(' (copy)',' (копия)')});
const explanations:Record<string,[string,string]>={CONFLICT:['Another revision was saved. Save a separate copy before reopening.','Сохранена другая ревизия. Сохраните отдельную копию перед повторным открытием.'],
  START_REQUIRED:['Choose a starting node.','Выберите начальный узел.'],INVALID:['Check titles, links and field lengths.','Проверьте названия, связи и длину полей.'],
  MATERIAL_UNAVAILABLE:['A pinned material is unavailable. Check its revision.','Закреплённый материал недоступен. Проверьте его ревизию.'],
  MATERIAL_VERSION_CONFLICT:['Use the same revision of each material across the adventure.','Закрепите одинаковую ревизию материала во всём приключении.'],
  RULES_CONFLICT:['The pinned NPC and adventure use different rules versions.','Закреплённые версии правил NPC и приключения различаются.'],
  MAP_VERSION_CONFLICT:['Two pinned materials use different revisions of one map.','Два материала ссылаются на разные ревизии одной карты.'],
  MAP_UNAVAILABLE:['The map is unavailable. Your draft is preserved.','Карта недоступна. Ваш черновик сохранён.'],ADVENTURE_SCENE_LIMIT:['A campaign can contain up to 128 prepared boards per adventure.','Кампания поддерживает до 128 подготовленных досок на приключение.'],
  ADVENTURE_MAP_LIMIT:['This adventure exceeds the campaign map limit (24 unique maps or 32 MiB of backgrounds).','Превышен лимит кампании: 24 уникальные карты или 32 МиБ фонов.'],
  RULES_UNAVAILABLE:['The selected rules package is unavailable.','Выбранный пакет правил недоступен.'],NOT_FOUND:['This project is unavailable.','Проект недоступен.']};
function explain(cause:unknown,t:Translate){const message=cause instanceof Error?cause.message:'';const pair=explanations[message];return pair?t(...pair):t('The action failed. Try again.','Операция не выполнена. Попробуйте ещё раз.')+(message?' ('+message+')':'');}

export function AdventureBuilder(props:Props){
  const t:Translate=(en,ru)=>props.language==='ru'?ru:en;
  const [id,setId]=useState(currentId),[project,setProject]=useState<AdventureProject|null>(null),[cards,setCards]=useState<AdventureCard[]>([]);
  const [revision,setRevision]=useState(historicalRevision),[snapshot,setSnapshot]=useState<AdventureDocument|null>(null);
  const [error,setError]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[title,setTitle]=useState('');
  const pending=useRef(new Map<string,string>());
  useEffect(()=>{const sync=()=>{setId(currentId());setRevision(historicalRevision());};window.addEventListener('hashchange',sync);window.addEventListener('popstate',sync);
    return()=>{window.removeEventListener('hashchange',sync);window.removeEventListener('popstate',sync);};},[]);
  useEffect(()=>{const controller=new AbortController();setError('');setLoading(true);
    const load=async()=>{if(id){const result=await api<{project:AdventureProject}>(base+'/'+id,{signal:controller.signal});
      const historical=revision!==null?await api<{document:AdventureDocument}>(base+'/'+id+'/revisions/'+revision,{signal:controller.signal}):null;
      if(!controller.signal.aborted){setProject(result.project);setSnapshot(historical?.document??null);}}
      else{const result=await api<{projects:AdventureCard[]}>(base,{signal:controller.signal});if(!controller.signal.aborted){setCards(result.projects);setProject(null);}}};
    void load().catch(e=>{if(!controller.signal.aborted){setProject(null);setSnapshot(null);setError(explain(e,t));}}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[id,revision]);
  function go(id:string|null){window.location.hash=id?'adventures/'+id:'adventures';setRevision(null);setId(id);}
  async function create(demo:boolean){
    if(busy||(!demo&&!title.trim()))return;
    const key=demo?'demo:'+props.language:'new:'+title.trim(),projectId=pending.current.get(key)??crypto.randomUUID();
    pending.current.set(key,projectId);setBusy(true);setError('');
    try{const response=await api<{project:AdventureProject}>(base+(demo?'/caravan':''),post(demo?{id:projectId,language:props.language}:{id:projectId,document:blankAdventure(title.trim())}));
      pending.current.delete(key);go(response.project.id);}
    catch(e){setError(explain(e,t));}finally{setBusy(false);}
  }
  if(id&&project?.id===id&&!loading&&revision!==null&&snapshot)return <HistoricalView old={snapshot} project={project} revision={revision} t={t} open={()=>go(id)}/>;
  if(id&&project?.id===id&&!loading&&revision===null)return <Editor key={props.ownerId+id} ownerId={props.ownerId} initial={project} t={t} onBack={()=>go(null)} onCopy={go} onCampaign={props.onCampaign}/>;
  return <main className="adv-suite adv-library"><header><button className="back-link" onClick={props.onBack}>← {t('Master Studio','Мастерская ведущего')}</button>
    <h1>{t('Adventure Builder','Конструктор приключений')}</h1></header>
    {error&&<p role="alert">{error}</p>}{loading?<p role="status">{t('Loading…','Загрузка…')}</p>:
    id?<button onClick={()=>go(null)}>{t('Back to projects','К проектам')}</button>:<>
      <section className="adv-library-actions"><article className="adv-sample"><img src={covers.caravan} alt=""/><div><h2>{t('The Vanishing Caravan','Исчезновение торгового каравана')}</h2>
        <p>{t('An editable mystery for 2–5 players · 60–120 min','Редактируемое расследование для 2–5 игроков · 60–120 мин')}</p>
        <button disabled={busy} aria-label={t('The Vanishing Caravan','Исчезновение торгового каравана')} onClick={()=>void create(true)}>{t('Create from adventure','Создать по образцу')}</button></div></article>
        <form className="adv-new" onSubmit={e=>{e.preventDefault();void create(false);}}><h2>{t('New adventure','Новое приключение')}</h2>
          <label>{t('Adventure title','Название приключения')}<input maxLength={100} value={title} onChange={e=>setTitle(e.target.value)}/></label>
          <button disabled={!title.trim()||busy}>{t('New adventure','Создать приключение')}</button></form></section>
      <h2>{t('My adventures','Мои приключения')}</h2><section className="adv-cards">{cards.map(c=><article key={c.id}><button onClick={()=>go(c.id)}>
        <img src={covers[c.cover]} alt=""/><div><strong>{c.title}</strong><small>{c.publishedRevision?t('Published','Опубликовано')+' r'+c.publishedRevision:t('Draft','Черновик')} · r{c.revision}</small></div></button>
        <button className="adv-card-copy" disabled={busy} aria-label={t('Duplicate adventure ','Дублировать приключение ')+c.title} onClick={async()=>{
          setBusy(true);setError('');try{
            const result=await api<{project:AdventureProject}>(base+'/'+c.id),key='copy:'+c.id+':'+result.project.revision;
            const id=pending.current.get(key)??crypto.randomUUID();pending.current.set(key,id);
            const response=await api<{project:AdventureProject}>(base,post({id,document:copyDocument(result.project.document,t)}));pending.current.delete(key);go(response.project.id);
          }catch(e){setError(explain(e,t));}finally{setBusy(false);}
        }}>{t('Duplicate','Дублировать')}</button></article>)}</section>
    </>}</main>;
}

function HistoricalView({old,project,revision,t,open}:{old:AdventureDocument;project:AdventureProject;revision:number;t:Translate;open:()=>void}){
  const [active,setActive]=useState(old.startNodeId),[compare,setCompare]=useState(false),[library,setLibrary]=useState<MaterialRow[]>([]);
  useEffect(()=>{const controller=new AbortController();void api<{materials:MaterialRow[]}>('/api/master-studio/materials',{signal:controller.signal})
    .then(r=>{if(!controller.signal.aborted)setLibrary(r.materials);}).catch(()=>{});return()=>controller.abort();},[]);
  const node=old.nodes.find(n=>n.id===active);
  return <main className="adv-suite adv-editor"><header className="adv-top"><div><small>{project.releases.includes(revision)?t('Published revision','Опубликованная ревизия'):t('Historical revision','Историческая ревизия')} · r{revision}</small>
    <h1>{old.title}</h1></div><div className="adv-btns"><button onClick={()=>setCompare(!compare)}>{t('Compare with current revision','Сравнить с текущей ревизией')}</button>
    <button onClick={open}>{t('Open current project','Открыть текущий проект')} · r{project.revision}</button></div></header>
    <div className="adv-history-layout"><aside className="adv-structure"><h3>{t('Structure','Структура')}</h3>{old.nodes.map(n=><div key={n.id}><button aria-pressed={n.id===active} onClick={()=>setActive(n.id)}>{n.title}</button></div>)}</aside>
    <article className="adv-preview">{compare?<VersionCompare old={old} current={project.document} materials={library} t={t}/>:<><img src={covers[old.cover]} alt=""/><p>{old.description}</p>
      {node&&<><small>{node.chapter} · {nodeKindName(node.kind,t)}</small><h2>{node.title}</h2><p>{node.publicText}</p>{node.gmNotes&&<details><summary>{t('GM notes','Заметки ведущего')}</summary><p>{node.gmNotes}</p></details>}
      {node.materials.map(pin=><p key={pin.id}><PinnedTitle pin={pin} row={library.find(m=>m.id===pin.id)} t={t}/></p>)}
      {old.edges.filter(e=>e.from===node.id).map(e=><button key={e.id} onClick={()=>setActive(e.to)}>{e.title} → {old.nodes.find(n=>n.id===e.to)?.title}</button>)}</>}</>}</article></div></main>;
}

function Editor({initial,ownerId,t,onBack,onCopy,onCampaign}:{initial:AdventureProject;ownerId:string;t:Translate;onBack:()=>void;onCopy:(id:string)=>void;onCampaign:(id:string)=>void}){
  const [project,setProject]=useState(initial),[doc,setDoc]=useState(initial.document);
  const viewKey='everdoor.adventure.view.'+ownerId+'.'+initial.id;
  function remembered<T extends string>(field:string,values:readonly T[],fallback:T):T{
    try{const last=sessionStorage.getItem(viewKey+'.'+field) as T|null;return last&&values.includes(last)?last:fallback;}catch{return fallback;}
  }
  const [selection,setSelection]=useState<StorySelection>(()=>{let id=initial.document.startNodeId;
    try {const last=sessionStorage.getItem(viewKey+'.node');if(initial.document.nodes.some(n=>n.id===last))id=last;}catch{/* New view. */}
    return {nodes:id?[id]:[],edge:null};});
  const selected=selection.nodes.at(-1)??null;
  const [left,setLeft]=useState(()=>remembered('left',['structure','library'] as const,'structure'));
  const clipKey='everdoor.adventure.clipboard.'+ownerId;
  const [mapRows,setMapRows]=useState<MapProjectRow[]>([]),[clipboard,setClipboard]=useState<ReturnType<typeof fragment>|null>(()=>{
    try{const parsed=adventureDraftSchema.safeParse(JSON.parse(sessionStorage.getItem(clipKey)??'null'));return parsed.success?{nodes:parsed.data.nodes,edges:parsed.data.edges}:null;}catch{return null;}
  });
  const [chapter,setChapter]=useState('');
  const [store]=useState(()=>adventureDraftStore(ownerId,initial.id));
  const [recovery,setRecovery]=useState(()=>{const draft=store.read();return draft&&JSON.stringify(draft.doc)!==JSON.stringify(initial.document)?draft:null;});
  const [draftBase,setDraftBase]=useState(initial.revision),[conflict,setConflict]=useState(false),[localSaved,setLocalSaved]=useState(true);
  const [history,setHistory]=useState<AdventureDocument[]>([]),[future,setFuture]=useState<AdventureDocument[]>([]);
  const [tab,setTab]=useState(()=>remembered('tab',['graph','outline','preview'] as const,'graph'));
  const [panel,setPanel]=useState(()=>remembered('panel',['node','info','release'] as const,'node'));
  useEffect(()=>{try{for(const [field,value] of Object.entries({left,tab,panel}))sessionStorage.setItem(viewKey+'.'+field,value);}catch{/* In memory. */}},[left,tab,panel,viewKey]);
  const [materials,setMaterials]=useState<MaterialRow[]>([]),[ruleChoices,setRuleChoices]=useState<CharacterPackagePin[]>([]);
  const [campaigns,setCampaigns]=useState<{campaign:{id:string;title:string};role:string}[]>([]);
  const [target,setTarget]=useState(''),[release,setRelease]=useState(initial.releases[0]??0),[pastRevision,setPastRevision]=useState(initial.revision);
  const [shownRevisions,setShownRevisions]=useState(40);
  const [comparison,setComparison]=useState<AdventureDocument|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const pending=useRef(new Map<string,string>()),job=useRef(false);
  const dirty=useMemo(()=>doc!==project.document&&JSON.stringify(doc)!==JSON.stringify(project.document),[doc,project.document]);
  const assets=useMemo<StoryAsset[]>(()=>[
    ...materials.filter(m=>!m.archived).map(m=>({key:'material/'+m.id,id:m.id,revision:m.revision,title:m.title,kind:m.kind,rawMap:false,...(materialArt(m,m.revision)&&{thumbnail:materialArt(m,m.revision)!})})),
    ...mapRows.filter(m=>!m.archivedAt).map(m=>({key:'map/'+m.id,id:m.id,revision:m.revision,title:m.title,kind:'MAP' as const,rawMap:true,thumbnail:'/api/map-studio/projects/'+m.id+'/thumbnail?r='+m.revision})),
  ],[materials,mapRows]);
  useEffect(()=>{const controller=new AbortController(),options={signal:controller.signal};
    void Promise.all([api<{materials:MaterialRow[]}>('/api/master-studio/materials',options),api<typeof campaigns>('/api/campaigns',options),
      api<{items:{pin:CharacterPackagePin}[]}>('/api/rulesets/builtins',options),api<{items:{versions:{pin:CharacterPackagePin}[]}[]}>('/api/rulesets',options),
      api<{projects:MapProjectRow[]}>('/api/map-studio/projects',options)])
      .then(([lib,rows,builtin,own,maps])=>{if(!controller.signal.aborted){setMaterials(lib.materials);setMapRows(maps.projects);setCampaigns(rows.filter(c=>c.role!=='PLAYER'));
        setRuleChoices([...builtin.items,...own.items.flatMap(r=>r.versions)].map(r=>r.pin));}}).catch(e=>{if(!controller.signal.aborted)setError(explain(e,t));});return()=>controller.abort();
  },[]);
  useEffect(()=>{function check(e:BeforeUnloadEvent){if(dirty){e.preventDefault();e.returnValue='';}}window.addEventListener('beforeunload',check);return()=>window.removeEventListener('beforeunload',check);},[dirty]);
  function apply(next:AdventureDocument){setDoc(next);if(next===project.document)store.clear();else setLocalSaved(store.write(next,draftBase));}
  function edit(next:AdventureDocument){setHistory(p=>[...p.slice(-59),doc]);setFuture([]);apply(next);setNotice('');setError('');if(!conflict)setComparison(null);}
  function undo(){const prev=history.at(-1);if(prev){setHistory(history.slice(0,-1));setFuture([doc,...future]);apply(prev);}}
  function redo(){const next=future[0];if(next){setFuture(future.slice(1));setHistory([...history,doc]);apply(next);}}
  async function task(action:()=>Promise<void>){if(job.current)return;job.current=true;setBusy(true);setError('');setNotice('');
    try{await action();}catch(e){setError(explain(e,t));if(e instanceof Error&&e.message==='CONFLICT'){
      const current=await api<{project:AdventureProject}>(url).catch(()=>null);
      if(current){setProject(current.project);setComparison(current.project.document);setPanel('release');setConflict(true);}
    }}finally{job.current=false;setBusy(false);}}
  function replayKey(key:string){const id=pending.current.get(key)??crypto.randomUUID();pending.current.set(key,id);return id;}
  const node=doc.nodes.find(n=>n.id===selected);
  function select(s:StorySelection){setSelection(s);setPanel('node');try{sessionStorage.setItem(viewKey+'.node',s.nodes.at(-1)??'');}catch{/* In memory. */}}
  function choose(id:string){select({nodes:[id],edge:null});}
  function addNode(copy?:AdventureNode){
    const added=createAdventureNode(copy?copy.title.slice(0,90)+t(' (copy)',' (копия)'):t('New scene','Новая сцена'),doc.nodes.length);
    if(doc.nodes.length>=adventureLimits.nodes)return;
    if(copy)Object.assign(added,{...copy,id:added.id,title:added.title,x:Math.min(adventureLimits.coordinate,copy.x+32),y:Math.min(adventureLimits.coordinate,copy.y+50)});
    const last=doc.nodes.at(-1);
    const edges=tab==='outline'&&last&&!copy&&doc.edges.length<adventureLimits.edges?[...doc.edges,{id:crypto.randomUUID(),from:last.id,to:added.id,title:t('Continue','Дальше'),description:'',gmNotes:'',condition:''}]:doc.edges;
    edit({...doc,startNodeId:doc.startNodeId??added.id,nodes:[...doc.nodes,added],edges});choose(added.id);
  }
  const url=base+'/'+project.id;
  async function save(){
    if(!dirty)return project;
    const result=await api<{project:AdventureProject}>(url,{method:'PUT',body:JSON.stringify({expectedRevision:draftBase,document:doc})});
    setProject(result.project);setDoc(result.project.document);setDraftBase(result.project.revision);setPastRevision(result.project.revision);store.clear();return result.project;
  }
  async function publish(action:'validate'|'publish'){
    const saved=await save();
    const result=await api<{revision?:number;warnings:string[]}>(url+'/'+action,post({expectedRevision:saved.revision}));
    const warnings=result.warnings.length?' · '+t('Unreachable nodes','Узлы вне маршрута')+': '+result.warnings.map(id=>doc.nodes.find(n=>n.id===id)?.title).join(', '):'';
    if(action==='publish'){setProject({...saved,releases:[...new Set([saved.revision,...saved.releases])]});setRelease(saved.revision);setPanel('release');}
    setNotice((action==='publish'?t('Published','Опубликовано'):t('Structure verified','Структура проверена'))+' · r'+saved.revision+warnings);
  }
  async function deploy(){const key='deploy:'+project.id+':'+release+':'+target;
    const storageKey='everdoor.adventure.'+key;
    let requestId=replayKey(key);
    try {
      const previous=sessionStorage.getItem(storageKey);
      if(previous)requestId=previous;
      else sessionStorage.setItem(storageKey,requestId);
    }catch{ /* Keep the same request ID in memory if this browser disables storage. */ }
    const result=await api<{campaignId:string}>(url+'/releases/'+release+'/deploy',post({requestId,...(target?{campaignId:target}:{})}));
    pending.current.delete(key);
    try {sessionStorage.removeItem(storageKey);}catch{ /* The campaign has already been created. */ }
    onCampaign(result.campaignId);}
  useEffect(()=>{
    if(!dirty||recovery||conflict||error||!adventureDocumentSchema.safeParse(doc).success)return;
    const timer=setTimeout(()=>{if(!job.current)void task(async()=>{await save();});},12_000);
    return()=>clearTimeout(timer);
  },[doc,dirty,recovery,conflict,error]);
  function move(ids:string[],d:Point){const moving=new Set(ids);edit({...doc,nodes:doc.nodes.map(n=>moving.has(n.id)?{...n,x:n.x+d.x,y:n.y+d.y}:n)});}
  function connect(from:string,to:string,title=t('Continue','Дальше')){
    if(doc.edges.length>=adventureLimits.edges)return;
    const edge={id:crypto.randomUUID(),from,to,title,description:'',gmNotes:'',condition:''};
    edit({...doc,edges:[...doc.edges,edge]});select({nodes:[],edge:edge.id});
  }
  function graphAction(a:GraphAction,point?:Point){
    if(a==='undo'){undo();return;}if(a==='redo'){redo();return;}
    if(a==='delete'){
      if(!selection.nodes.length&&!selection.edge)return;
      const ids=new Set(selection.nodes),nodes=doc.nodes.filter(n=>!ids.has(n.id));
      edit({...doc,nodes,startNodeId:doc.startNodeId&&ids.has(doc.startNodeId)?nodes[0]?.id??null:doc.startNodeId,
        edges:doc.edges.filter(e=>e.id!==selection.edge&&!ids.has(e.from)&&!ids.has(e.to))});select({nodes:[],edge:null});return;
    }
    const source=a==='paste'?clipboard:fragment(doc,selection.nodes);if(!source?.nodes.length)return;
    if(a==='copy'){setClipboard(source);
      try{sessionStorage.setItem(clipKey,JSON.stringify({...blankAdventure('Clipboard'),nodes:source.nodes,edges:source.edges}));}catch{/* The current editor retains the copied selection. */}
      setNotice(t('Nodes copied','Узлы скопированы')+' · '+source.nodes.length);return;}
    const next=pasteNodes(doc,source,t(' (copy)',' (копия)'),point);
    if(next){edit(next.doc);select({nodes:next.ids,edge:null});}else setError(t('The graph limit is 250 nodes and 1,000 transitions.','Лимит графа — 250 узлов и 1000 переходов.'));
  }
  async function attachAsset(key:string,targetId:string|null,point?:Point){
    const asset=assets.find(a=>a.key===key);if(!asset)return;
    const targetNode=doc.nodes.find(n=>n.id===targetId);
    if(!targetNode&&doc.nodes.length>=adventureLimits.nodes||targetNode&&targetNode.materials.length>=adventureLimits.pins){
      setError(t('No space for another node or material.','Достигнут лимит узлов или материалов.'));return;}
    let pin={id:asset.id,revision:asset.revision};
    if(asset.rawMap){
      const wrapper=await api<{pin:typeof pin}>(url+'/map-material',post({mapId:asset.id,revision:asset.revision}));
      pin=wrapper.pin;
      const lib=await api<{materials:MaterialRow[]}>('/api/master-studio/materials');setMaterials(lib.materials);
    }
    if(targetNode){
      if(targetNode.materials.some(p=>p.id===pin.id)){setNotice(t('Already attached to this node.','Уже прикреплено к узлу.'));return;}
      edit({...doc,nodes:doc.nodes.map(n=>n.id===targetNode.id?{...n,materials:[...n.materials,pin]}:n)});choose(targetNode.id);
    }else{
      const added=createAdventureNode(asset.title.slice(0,100),doc.nodes.length,assetKind[asset.kind]);added.materials=[pin];
      if(point){added.x=Math.max(0,Math.min(adventureLimits.coordinate,Math.round(point.x)));added.y=Math.max(0,Math.min(adventureLimits.coordinate,Math.round(point.y)));}
      edit({...doc,nodes:[...doc.nodes,added],startNodeId:doc.startNodeId??added.id});choose(added.id);
    }
  }
  async function duplicate(){
    const key='copy:'+JSON.stringify(doc);
    const result=await api<{project:AdventureProject}>(base,post({id:replayKey(key),document:copyDocument(doc,t)}));pending.current.delete(key);
    if(conflict)store.clear();onCopy(result.project.id);
  }
  function restore(){
    if(!recovery)return;store.dismiss(recovery.time);setDraftBase(recovery.revision);setDoc(recovery.doc);setLocalSaved(store.write(recovery.doc,recovery.revision));
    if(recovery.revision!==project.revision){setConflict(true);setComparison(project.document);setPanel('release');}
    setRecovery(null);
  }
  function keepServer(){
    if(recovery)store.dismiss(recovery.time);setConflict(false);setRecovery(null);setDoc(project.document);setDraftBase(project.revision);setComparison(null);
    setError('');setHistory([]);setFuture([]);store.clear();
  }
  const edge=doc.edges.find(e=>e.id===selection.edge);
  const hasReturn=edge&&doc.edges.some(e=>e.from===edge.to&&e.to===edge.from);
  const updateEdge=(patch:Partial<NonNullable<typeof edge>>)=>edge&&edit({...doc,edges:doc.edges.map(e=>e.id===edge.id?{...e,...patch}:e)});
  const actions=<><button disabled={busy||!history.length} onClick={undo}>{t('Undo','Отменить')}</button><button disabled={busy||!future.length} onClick={redo}>{t('Redo','Повторить')}</button>
    <button disabled={busy||!dirty||conflict||!!recovery} onClick={()=>void task(async()=>{await save();})}>{t('Save','Сохранить')}</button>
    <button disabled={busy||conflict||!!recovery} onClick={()=>void task(()=>publish('validate'))}>{t('Validate','Проверить')}</button>
    <button className="adv-primary" disabled={busy||conflict||!!recovery} onClick={()=>void task(()=>publish('publish'))}>{t('Publish revision','Опубликовать ревизию')}</button></>;
  return <main className="adv-suite adv-editor" data-workspace-dirty={dirty}><header className="adv-top"><div><button className="back-link" disabled={busy} onClick={()=>{if(!dirty||confirm(t('Leave this draft and return to projects?','Выйти из черновика к проектам?')))onBack();}}>← {t('My adventures','Мои приключения')}</button>
    <h1 data-workspace-title={doc.title} data-workspace-id={project.id}>{doc.title||t('Untitled','Без названия')}</h1><small role="status">{busy?t('Working…','Обработка…'):dirty?(localSaved?t('Draft saved on this device','Черновик сохранён на устройстве'):t('Local storage full · save now','Локальное хранилище недоступно · сохраните')):t('Saved','Сохранено')} · r{project.revision}</small></div><div className="adv-btns">{actions}</div></header>
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    {recovery&&<section className="adv-recovery" role="status"><span>{t('A local draft is available.','Найден локальный черновик.')} r{recovery.revision} · {new Date(recovery.time).toLocaleString()}</span>
      <button onClick={restore}>{t('Restore draft','Восстановить черновик')}</button><button onClick={keepServer}>{t('Use saved revision','Открыть сохранённую ревизию')}</button></section>}
    {conflict&&<section className="adv-recovery" role="status"><span>{t('A newer revision exists. Compare your work and keep either version.','На сервере новая ревизия. Сравните изменения и выберите версию.')}</span>
      <button onClick={()=>void task(duplicate)}>{t('Save draft as a copy','Сохранить черновик как копию')}</button><button onClick={keepServer}>{t('Keep server revision','Оставить серверную ревизию')}</button></section>}
    <fieldset disabled={busy||!!recovery} className="adv-workspace">
    <aside className="adv-structure"><nav className="adv-tabs"><button onClick={()=>setLeft('structure')} aria-pressed={left==='structure'}>{t('Structure','Структура')}</button>
      <button onClick={()=>setLeft('library')} aria-pressed={left==='library'}>{t('Library','Библиотека')}</button></nav>
      <button onClick={()=>addNode()} disabled={doc.nodes.length>=adventureLimits.nodes}>＋ {t('Add node','Добавить узел')}</button>
      {left==='library'?<AdventureLibrary assets={assets} t={t} attach={key=>void task(()=>attachAsset(key,selected))}/>:doc.nodes.map((n,i)=><div key={n.id}>{n.chapter&&doc.nodes[i-1]?.chapter!==n.chapter&&<small>{n.chapter}</small>}<button aria-pressed={selection.nodes.includes(n.id)} onClick={()=>choose(n.id)}>{n.title||'…'}</button></div>)}
    </aside>
    <section className="adv-center"><nav className="adv-tabs">{(['graph','outline','preview'] as const).map((v,i)=><button key={v} aria-pressed={tab===v} onClick={()=>setTab(v)}>{[t('Graph','Граф'),t('Outline','Список'),t('Preview','Предпросмотр')][i]}</button>)}</nav>
      {tab==='graph'?<AdventureGraph doc={doc} selection={selection} materials={materials} viewKey={viewKey+'.camera'} onSelect={select} onMove={move} onConnect={connect}
        onDropAsset={(key,id,at)=>void task(()=>attachAsset(key,id,at))} onAction={graphAction} canPaste={!!clipboard} t={t}/>:tab==='outline'?<ol className="adv-outline">
        {doc.nodes.map((n,i)=><li key={n.id}><button onClick={()=>choose(n.id)} aria-pressed={n.id===selected}><small>{nodeKindName(n.kind,t)} · {n.chapter}</small><strong>{n.title}</strong></button>
          <button aria-label={t('Move earlier','Переместить выше')+' '+n.title} disabled={!i} onClick={()=>{const nodes=[...doc.nodes];nodes.splice(i,1);nodes.splice(i-1,0,n);edit({...doc,nodes});}}>↑</button></li>)}</ol>:
      <article className="adv-preview"><img src={covers[doc.cover]} alt=""/><h2>{doc.title}</h2><p>{doc.description}</p><small>{[doc.author,doc.duration,doc.players].filter(Boolean).join(' · ')}</small>
        {(node??doc.nodes[0])?.visibility==='PUBLIC'&&<><h3>{(node??doc.nodes[0])?.title}</h3><p>{(node??doc.nodes[0])?.publicText}</p></>}</article>}
    </section>
    <aside className="adv-inspector"><nav className="adv-tabs">{(['node','info','release'] as const).map((v,i)=><button key={v} aria-pressed={v===panel} onClick={()=>setPanel(v)}>{[t('Node','Узел'),t('Adventure','Проект'),t('Versions','Версии')][i]}</button>)}</nav>
      {panel==='node'?(selection.nodes.length>1?<div className="adv-fields"><h3>{t('Selected nodes','Выбрано узлов')} · {selection.nodes.length}</h3>
        <label>{t('Chapter or group','Глава или группа')}<input maxLength={80} value={chapter} onChange={e=>setChapter(e.target.value)}/></label>
        <button onClick={()=>edit({...doc,nodes:doc.nodes.map(n=>selection.nodes.includes(n.id)?{...n,chapter:chapter.trim()}:n)})}>{t('Assign chapter','Назначить главу')}</button>
        {(['copy','duplicate','delete'] as const).map((a,i)=><button key={a} onClick={()=>graphAction(a)}>{[t('Copy selection','Копировать выделенное'),t('Duplicate selection','Дублировать выделенное'),t('Delete selection','Удалить выделенное')][i]}</button>)}</div>:
        edge?<div className="adv-fields"><h3>{t('Transition properties','Свойства перехода')}</h3>
          <label>{t('Transition label','Название перехода')}<input maxLength={100} value={edge.title} onChange={e=>updateEdge({title:e.target.value})}/></label>
          {(['from','to'] as const).map((key,i)=><label key={key}>{i?t('Destination','Назначение'):t('Origin','Начало')}<select aria-label={i?t('Destination','Назначение'):t('Origin','Начало')} value={edge[key]} onChange={e=>updateEdge({[key]:e.target.value})}>{doc.nodes.map(n=><option key={n.id} value={n.id}>{n.title}</option>)}</select></label>)}
          <button onClick={()=>updateEdge({from:edge.to,to:edge.from})}>{t('Reverse direction','Сменить направление')}</button>
          {edge.from!==edge.to&&<button disabled={doc.edges.length>=adventureLimits.edges||hasReturn}
            onClick={()=>connect(edge.to,edge.from,t('Return','Вернуться'))}>
            {hasReturn?t('Return path exists','Обратный путь уже есть'):t('Add return path','Добавить обратный путь')}
          </button>}
          {(['condition','description','gmNotes'] as const).map((key,i)=><label key={key}>{[t('Condition','Условие'),t('Description','Описание'),t('GM notes','Заметки ведущего')][i]}<textarea maxLength={4000} value={edge[key]} onChange={e=>updateEdge({[key]:e.target.value})}/></label>)}
          <button onClick={()=>graphAction('delete')}>{t('Delete transition','Удалить переход')}</button></div>:
        node?<NodeInspector key={node.id} doc={doc} node={node} materials={materials} edit={edit} t={t} copy={()=>addNode(node)} remove={()=>{const next=removeAdventureNode(doc,node.id);edit(next);select({nodes:next.nodes[0]?[next.nodes[0].id]:[],edge:null});}}/>:
        <p>{t('Add or select a node to edit it.','Добавьте или выберите узел для редактирования.')}</p>):panel==='info'?<div className="adv-fields"><h3>{t('Adventure details','Сведения о приключении')}</h3>
        <label>{t('Adventure title','Название приключения')}<input maxLength={100} value={doc.title} onChange={e=>edit({...doc,title:e.target.value})}/></label>
        <label>{t('Description','Описание')}<textarea maxLength={4000} value={doc.description} onChange={e=>edit({...doc,description:e.target.value})}/></label>
        {(['author','players','duration'] as const).map((v,i)=><label key={v}>{[t('Author','Автор'),t('Players','Число игроков'),t('Duration','Продолжительность')][i]}<input maxLength={[80,40,60][i]} value={doc[v]} onChange={e=>edit({...doc,[v]:e.target.value})}/></label>)}
        <label>{t('Tags','Метки')}<input maxLength={320} key={project.id+':tags'} defaultValue={doc.tags.join(', ')} onBlur={e=>{const tags=e.target.value.split(',').map(s=>s.trim().slice(0,40)).filter(Boolean).slice(0,12);if(tags.join()!==doc.tags.join())edit({...doc,tags});}}/></label>
        <label>{t('Cover','Обложка')}<select value={doc.cover} onChange={e=>edit({...doc,cover:e.target.value as AdventureDocument['cover']})}>{coverNames.map((v,i)=><option key={v} value={v}>{[t('Cartographer','Картограф'),t('Ember','Угли'),t('Tide','Прилив'),t('Hearth','Очаг'),t('Caravan','Караван')][i]}</option>)}</select></label>
        <label>{t('Rules package','Пакет правил')}<select value={doc.rulesPin?.digest??''} onChange={e=>edit({...doc,rulesPin:ruleChoices.find(r=>r.digest===e.target.value)??null})}><option value="">{t('System-neutral','Вне системы')}</option>
          {ruleChoices.map(pin=><option key={pin.digest} value={pin.digest}>{pin.packageId} · {pin.version}</option>)}</select></label>
      </div>:<div className="adv-fields"><h3>{t('Saved revisions','Сохранённые ревизии')}</h3>
        <label>{t('Revision to inspect','Ревизия для сравнения')}<select aria-label={t('Revision to inspect','Ревизия для сравнения')} value={pastRevision} onChange={e=>setPastRevision(Number(e.target.value))}>
          {Array.from({length:Math.min(shownRevisions,project.revision)},(_,i)=>project.revision-i).map(r=><option key={r} value={r}>
            r{r} · {project.releases.includes(r)?t('Published','Опубликовано'):t('Draft','Черновик')}{r===project.revision?' · '+t('Current','Текущая'):''}</option>)}</select></label>
        {shownRevisions<project.revision&&<button onClick={()=>setShownRevisions(n=>n+40)}>{t('Show older revisions','Показать более ранние ревизии')}</button>}
        <a href={'#adventures/'+project.id+'?revision='+pastRevision}>{t('Read saved revision','Открыть сохранённую ревизию')} · r{pastRevision}</a>
        <button disabled={pastRevision<1||pastRevision>project.revision} onClick={()=>void task(async()=>{const {document}=await api<{document:AdventureDocument}>(url+'/revisions/'+pastRevision);
          setComparison(document);})}>{t('Compare with draft','Сравнить с черновиком')}</button>
        {comparison&&<VersionCompare old={comparison} current={doc} materials={materials} t={t}/>}
        <button onClick={()=>void task(duplicate)}>{t('Make independent copy','Создать независимую копию')}</button>
        {project.releases.length>0&&<><h3>{t('Start an adventure','Начать приключение')}</h3><label>{t('Published version','Опубликованная версия')}<select aria-label={t('Published version','Опубликованная версия')} value={release} onChange={e=>setRelease(Number(e.target.value))}>{project.releases.map(r=><option key={r} value={r}>r{r}</option>)}</select></label>
          <label>{t('Campaign','Кампания')}<select aria-label={t('Campaign','Кампания')} value={target} onChange={e=>setTarget(e.target.value)}><option value="">{t('New campaign','Новая кампания')}</option>{campaigns.map(c=><option key={c.campaign.id} value={c.campaign.id}>{c.campaign.title}</option>)}</select></label>
          <button className="adv-primary" disabled={dirty} onClick={()=>void task(deploy)}>{target?t('Add to campaign','Добавить в кампанию'):t('Create campaign','Создать кампанию')}</button></>}
      </div>}
    </aside></fieldset></main>;
}
