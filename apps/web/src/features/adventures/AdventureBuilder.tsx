import { useEffect,useRef,useState } from 'react';
import { blankAdventure,createAdventureNode,removeAdventureNode,compareAdventureVersions,coverNames,
  type AdventureDocument,type AdventureProject,type AdventureCard,type AdventureNode } from '@nri/contracts/adventures';
import type {MaterialRow} from '@nri/contracts/master-studio';
import type {CharacterPackagePin} from '@nri/contracts/characters';
import {api} from '../../services/api';
import {AdventureGraph,nodeKindName,type Translate} from './AdventureGraph';
import {NodeInspector} from './NodeInspector';
import './adventures.css';

const base='/api/adventures';
const covers:Record<AdventureDocument['cover'],string>={caravan:'/art/caravan-road.webp',cartographer:'/everdoor/cartographer-table.webp',ember:'/everdoor/ember-journal.webp',tide:'/everdoor/tide-journal.webp',hearth:'/everdoor/hearth.webp'};
type Props={language:'ru'|'en';onBack:()=>void;onCampaign:(campaignId:string)=>void};
const currentId=()=>/^#adventures\/([\da-f-]{36})$/i.exec(window.location.hash)?.[1]??null;
const post=(body:unknown)=>({method:'POST',body:JSON.stringify(body)});
const explanations:Record<string,[string,string]>={CONFLICT:['Another revision was saved. Save a separate copy before reopening.','Сохранена другая ревизия. Сохраните отдельную копию перед повторным открытием.'],
  START_REQUIRED:['Choose a starting node.','Выберите начальный узел.'],INVALID:['Check titles, links and field lengths.','Проверьте названия, связи и длину полей.'],
  MATERIAL_UNAVAILABLE:['A pinned material is unavailable. Check its revision.','Закреплённый материал недоступен. Проверьте его ревизию.'],
  MATERIAL_VERSION_CONFLICT:['Use the same revision of each material across the adventure.','Закрепите одинаковую ревизию материала во всём приключении.'],
  RULES_CONFLICT:['The pinned NPC and adventure use different rules versions.','Закреплённые версии правил NPC и приключения различаются.'],
  MAP_VERSION_CONFLICT:['Two pinned materials use different revisions of one map.','Два материала ссылаются на разные ревизии одной карты.'],
  RULES_UNAVAILABLE:['The selected rules package is unavailable.','Выбранный пакет правил недоступен.'],NOT_FOUND:['This project is unavailable.','Проект недоступен.']};
function explain(cause:unknown,t:Translate){const message=cause instanceof Error?cause.message:'';const pair=explanations[message];return pair?t(...pair):t('The action failed. Try again.','Операция не выполнена. Попробуйте ещё раз.')+(message?' ('+message+')':'');}

export function AdventureBuilder(props:Props){
  const t:Translate=(en,ru)=>props.language==='ru'?ru:en;
  const [id,setId]=useState(currentId),[project,setProject]=useState<AdventureProject|null>(null),[cards,setCards]=useState<AdventureCard[]>([]);
  const [error,setError]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[title,setTitle]=useState('');
  const pending=useRef(new Map<string,string>());
  useEffect(()=>{const sync=()=>setId(currentId());window.addEventListener('hashchange',sync);window.addEventListener('popstate',sync);
    return()=>{window.removeEventListener('hashchange',sync);window.removeEventListener('popstate',sync);};},[]);
  useEffect(()=>{const controller=new AbortController();setError('');setLoading(true);
    const load=async()=>{if(id){const result=await api<{project:AdventureProject}>(base+'/'+id,{signal:controller.signal});
      if(!controller.signal.aborted)setProject(result.project);}
      else{const result=await api<{projects:AdventureCard[]}>(base,{signal:controller.signal});if(!controller.signal.aborted){setCards(result.projects);setProject(null);}}};
    void load().catch(e=>{if(!controller.signal.aborted)setError(explain(e,t));}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[id]);
  function go(id:string|null){window.location.hash=id?'adventures/'+id:'adventures';setId(id);}
  async function create(demo:boolean){
    if(busy||(!demo&&!title.trim()))return;
    const key=demo?'demo:'+props.language:'new:'+title.trim(),projectId=pending.current.get(key)??crypto.randomUUID();
    pending.current.set(key,projectId);setBusy(true);setError('');
    try{const response=await api<{project:AdventureProject}>(base+(demo?'/caravan':''),post(demo?{id:projectId,language:props.language}:{id:projectId,document:blankAdventure(title.trim())}));
      pending.current.delete(key);go(response.project.id);}
    catch(e){setError(explain(e,t));}finally{setBusy(false);}
  }
  if(id&&project?.id===id&&!loading)return <Editor key={id} initial={project} t={t} onBack={()=>go(null)} onCopy={go} onCampaign={props.onCampaign}/>;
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
      <h2>{t('My adventures','Мои приключения')}</h2><section className="adv-cards">{cards.map(c=><button key={c.id} onClick={()=>go(c.id)}>
        <img src={covers[c.cover]} alt=""/><div><strong>{c.title}</strong><small>{c.publishedRevision?t('Published','Опубликовано')+' r'+c.publishedRevision:t('Draft','Черновик')} · r{c.revision}</small></div></button>)}</section>
    </>}</main>;
}

function Editor({initial,t,onBack,onCopy,onCampaign}:{initial:AdventureProject;t:Translate;onBack:()=>void;onCopy:(id:string)=>void;onCampaign:(id:string)=>void}){
  const [project,setProject]=useState(initial),[doc,setDoc]=useState(initial.document),[selected,select]=useState<string|null>(initial.document.startNodeId);
  const [history,setHistory]=useState<AdventureDocument[]>([]),[future,setFuture]=useState<AdventureDocument[]>([]);
  const [tab,setTab]=useState<'graph'|'outline'|'preview'>('graph'),[panel,setPanel]=useState<'node'|'info'|'release'>('node');
  const [materials,setMaterials]=useState<MaterialRow[]>([]),[ruleChoices,setRuleChoices]=useState<CharacterPackagePin[]>([]);
  const [campaigns,setCampaigns]=useState<{campaign:{id:string;title:string};role:string}[]>([]);
  const [target,setTarget]=useState(''),[release,setRelease]=useState(initial.releases[0]??0),[pastRevision,setPastRevision]=useState(initial.revision);
  const [comparison,setComparison]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const pending=useRef(new Map<string,string>()),job=useRef(false);
  const dirty=JSON.stringify(doc)!==JSON.stringify(project.document);
  useEffect(()=>{const controller=new AbortController(),options={signal:controller.signal};
    void Promise.all([api<{materials:MaterialRow[]}>('/api/master-studio/materials',options),api<typeof campaigns>('/api/campaigns',options),
      api<{items:{pin:CharacterPackagePin}[]}>('/api/rulesets/builtins',options),api<{items:{versions:{pin:CharacterPackagePin}[]}[]}>('/api/rulesets',options)])
      .then(([lib,rows,builtin,own])=>{if(!controller.signal.aborted){setMaterials(lib.materials);setCampaigns(rows.filter(c=>c.role!=='PLAYER'));
        setRuleChoices([...builtin.items,...own.items.flatMap(r=>r.versions)].map(r=>r.pin));}}).catch(e=>{if(!controller.signal.aborted)setError(explain(e,t));});return()=>controller.abort();
  },[]);
  useEffect(()=>{function check(e:BeforeUnloadEvent){if(dirty){e.preventDefault();e.returnValue='';}}window.addEventListener('beforeunload',check);return()=>window.removeEventListener('beforeunload',check);},[dirty]);
  function edit(next:AdventureDocument){setHistory(p=>[...p.slice(-59),doc]);setFuture([]);setDoc(next);setNotice('');setComparison('');}
  function undo(){const prev=history.at(-1);if(prev){setHistory(history.slice(0,-1));setFuture([doc,...future]);setDoc(prev);}}
  function redo(){const next=future[0];if(next){setFuture(future.slice(1));setHistory([...history,doc]);setDoc(next);}}
  async function task(action:()=>Promise<void>){if(job.current)return;job.current=true;setBusy(true);setError('');setNotice('');
    try{await action();}catch(e){setError(explain(e,t));}finally{job.current=false;setBusy(false);}}
  function replayKey(key:string){const id=pending.current.get(key)??crypto.randomUUID();pending.current.set(key,id);return id;}
  const node=doc.nodes.find(n=>n.id===selected);
  function choose(id:string){select(id);setPanel('node');}
  function addNode(copy?:AdventureNode){
    const added=createAdventureNode(copy?copy.title.slice(0,90)+t(' (copy)',' (копия)'):t('New scene','Новая сцена'),doc.nodes.length);
    if(copy)Object.assign(added,{...copy,id:added.id,title:added.title,x:Math.min(4000,copy.x+32),y:Math.min(2400,copy.y+50)});
    const last=doc.nodes.at(-1);
    const edges=tab==='outline'&&last&&!copy&&doc.edges.length<256?[...doc.edges,{id:crypto.randomUUID(),from:last.id,to:added.id,title:t('Continue','Дальше'),description:'',gmNotes:'',condition:''}]:doc.edges;
    edit({...doc,startNodeId:doc.startNodeId??added.id,nodes:[...doc.nodes,added],edges});choose(added.id);
  }
  const url=base+'/'+project.id;
  async function save(){
    if(!dirty)return project;
    const result=await api<{project:AdventureProject}>(url,{method:'PUT',body:JSON.stringify({expectedRevision:project.revision,document:doc})});
    setProject(result.project);setDoc(result.project.document);setPastRevision(result.project.revision);return result.project;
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
  const move=(id:string,x:number,y:number)=>edit({...doc,nodes:doc.nodes.map(n=>n.id===id?{...n,x,y}:n)});
  const actions=<><button disabled={busy||!history.length} onClick={undo}>{t('Undo','Отменить')}</button><button disabled={busy||!future.length} onClick={redo}>{t('Redo','Повторить')}</button>
    <button disabled={busy||!dirty} onClick={()=>void task(async()=>{await save();})}>{t('Save','Сохранить')}</button>
    <button disabled={busy} onClick={()=>void task(()=>publish('validate'))}>{t('Validate','Проверить')}</button>
    <button className="adv-primary" disabled={busy} onClick={()=>void task(()=>publish('publish'))}>{t('Publish revision','Опубликовать ревизию')}</button></>;
  return <main className="adv-suite adv-editor"><header className="adv-top"><div><button className="back-link" disabled={busy} onClick={()=>{if(!dirty||confirm(t('Leave without saving?','Выйти без сохранения?')))onBack();}}>← {t('My adventures','Мои приключения')}</button>
    <h1>{doc.title||t('Untitled','Без названия')}</h1><small role="status">{busy?t('Working…','Обработка…'):dirty?t('Unsaved changes','Есть изменения'):t('Saved','Сохранено')} · r{project.revision}</small></div><div className="adv-btns">{actions}</div></header>
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    <fieldset disabled={busy} className="adv-workspace">
    <aside className="adv-structure"><h3>{t('Structure','Структура')}</h3><button onClick={()=>addNode()} disabled={doc.nodes.length>=96}>＋ {t('Add node','Добавить узел')}</button>
      {doc.nodes.map((n,i)=><div key={n.id}>{n.chapter&&doc.nodes[i-1]?.chapter!==n.chapter&&<small>{n.chapter}</small>}<button aria-pressed={n.id===selected} onClick={()=>choose(n.id)}>{n.title||'…'}</button></div>)}
    </aside>
    <section className="adv-center"><nav className="adv-tabs">{(['graph','outline','preview'] as const).map((v,i)=><button key={v} aria-pressed={tab===v} onClick={()=>setTab(v)}>{[t('Graph','Граф'),t('Outline','Список'),t('Preview','Предпросмотр')][i]}</button>)}</nav>
      {tab==='graph'?<AdventureGraph doc={doc} selected={selected} onSelect={choose} onMove={move} t={t}/>:tab==='outline'?<ol className="adv-outline">
        {doc.nodes.map((n,i)=><li key={n.id}><button onClick={()=>choose(n.id)} aria-pressed={n.id===selected}><small>{nodeKindName(n.kind,t)} · {n.chapter}</small><strong>{n.title}</strong></button>
          <button aria-label={t('Move earlier','Переместить выше')+' '+n.title} disabled={!i} onClick={()=>{const nodes=[...doc.nodes];nodes.splice(i,1);nodes.splice(i-1,0,n);edit({...doc,nodes});}}>↑</button></li>)}</ol>:
      <article className="adv-preview"><img src={covers[doc.cover]} alt=""/><h2>{doc.title}</h2><p>{doc.description}</p><small>{[doc.author,doc.duration,doc.players].filter(Boolean).join(' · ')}</small>
        {(node??doc.nodes[0])&&<><h3>{(node??doc.nodes[0])?.title}</h3><p>{(node??doc.nodes[0])?.publicText}</p></>}</article>}
    </section>
    <aside className="adv-inspector"><nav className="adv-tabs">{(['node','info','release'] as const).map((v,i)=><button key={v} aria-pressed={v===panel} onClick={()=>setPanel(v)}>{[t('Node','Узел'),t('Adventure','Проект'),t('Versions','Версии')][i]}</button>)}</nav>
      {panel==='node'?(node?<NodeInspector key={node.id} doc={doc} node={node} materials={materials} edit={edit} t={t} copy={()=>addNode(node)} remove={()=>{const next=removeAdventureNode(doc,node.id);edit(next);select(next.nodes[0]?.id??null);}}/>:
        <p>{t('Add or select a node to edit it.','Добавьте или выберите узел для редактирования.')}</p>):panel==='info'?<div className="adv-fields"><h3>{t('Adventure details','Сведения о приключении')}</h3>
        <label>{t('Adventure title','Название приключения')}<input maxLength={100} value={doc.title} onChange={e=>edit({...doc,title:e.target.value})}/></label>
        <label>{t('Description','Описание')}<textarea maxLength={4000} value={doc.description} onChange={e=>edit({...doc,description:e.target.value})}/></label>
        {(['author','players','duration'] as const).map((v,i)=><label key={v}>{[t('Author','Автор'),t('Players','Число игроков'),t('Duration','Продолжительность')][i]}<input maxLength={[80,40,60][i]} value={doc[v]} onChange={e=>edit({...doc,[v]:e.target.value})}/></label>)}
        <label>{t('Tags','Метки')}<input maxLength={320} key={project.id+':tags'} defaultValue={doc.tags.join(', ')} onBlur={e=>{const tags=e.target.value.split(',').map(s=>s.trim().slice(0,40)).filter(Boolean).slice(0,12);if(tags.join()!==doc.tags.join())edit({...doc,tags});}}/></label>
        <label>{t('Cover','Обложка')}<select value={doc.cover} onChange={e=>edit({...doc,cover:e.target.value as AdventureDocument['cover']})}>{coverNames.map((v,i)=><option key={v} value={v}>{[t('Cartographer','Картограф'),t('Ember','Угли'),t('Tide','Прилив'),t('Hearth','Очаг'),t('Caravan','Караван')][i]}</option>)}</select></label>
        <label>{t('Rules package','Пакет правил')}<select value={doc.rulesPin?.digest??''} onChange={e=>edit({...doc,rulesPin:ruleChoices.find(r=>r.digest===e.target.value)??null})}><option value="">{t('System-neutral','Вне системы')}</option>
          {ruleChoices.map(pin=><option key={pin.digest} value={pin.digest}>{pin.packageId} · {pin.version}</option>)}</select></label>
      </div>:<div className="adv-fields"><h3>{t('Saved revisions','Сохранённые ревизии')}</h3>
        <label>{t('Revision to inspect','Ревизия для сравнения')}<input type="number" min={1} max={project.revision} value={pastRevision} onChange={e=>setPastRevision(Number(e.target.value))}/></label>
        <button disabled={pastRevision<1||pastRevision>project.revision} onClick={()=>void task(async()=>{const {document}=await api<{document:AdventureDocument}>(url+'/revisions/'+pastRevision);
          const d=compareAdventureVersions(document,doc);setComparison(t('Changed details','Изменённые поля')+' '+d.metadata.length+(d.reordered?' · '+t('Node order changed','Изменён порядок узлов'):'')+' · '+t('Nodes','Узлы')+' +'+d.nodes.added.length+' / −'+d.nodes.removed.length+' / ~'+d.nodes.changed.length+' · '+t('Transitions','Переходы')+' +'+d.edges.added.length+' / −'+d.edges.removed.length+' / ~'+d.edges.changed.length);})}>{t('Compare with draft','Сравнить с черновиком')}</button>
        {comparison&&<output>{comparison}</output>}
        <button onClick={()=>void task(async()=>{const key='copy:'+JSON.stringify(doc),copy={...doc,title:doc.title.slice(0,90)+t(' (copy)',' (копия)')};
          const result=await api<{project:AdventureProject}>(base,post({id:replayKey(key),document:copy}));pending.current.delete(key);onCopy(result.project.id);})}>{t('Make independent copy','Создать независимую копию')}</button>
        {project.releases.length>0&&<><h3>{t('Start an adventure','Начать приключение')}</h3><label>{t('Published version','Опубликованная версия')}<select aria-label={t('Published version','Опубликованная версия')} value={release} onChange={e=>setRelease(Number(e.target.value))}>{project.releases.map(r=><option key={r} value={r}>r{r}</option>)}</select></label>
          <label>{t('Campaign','Кампания')}<select aria-label={t('Campaign','Кампания')} value={target} onChange={e=>setTarget(e.target.value)}><option value="">{t('New campaign','Новая кампания')}</option>{campaigns.map(c=><option key={c.campaign.id} value={c.campaign.id}>{c.campaign.title}</option>)}</select></label>
          <button className="adv-primary" disabled={dirty} onClick={()=>void task(deploy)}>{target?t('Add to campaign','Добавить в кампанию'):t('Create campaign','Создать кампанию')}</button></>}
      </div>}
    </aside></fieldset></main>;
}
