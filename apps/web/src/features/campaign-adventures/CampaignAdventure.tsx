import { useCallback,useEffect,useRef,useState } from 'react';
import { createPortal } from 'react-dom';
import { SourcePanel } from './SourcePanel';
import { Handout } from './Handout';
import type { Socket } from 'socket.io-client';
import { campaignAdventureViewSchema,type CampaignAdventureView,type PublicMaterial,type DirectorAction,type DirectorView } from '@nri/contracts/campaign-adventures';
import { api } from '../../services/api';
import { term,type Translate,type Edit,type Language } from './labels';
import { MaterialEditor } from './MaterialEditor';
import { Chronicle } from './Chronicle';
import { Board } from './Board';
import './director.css';

type Props={language:Language;campaignId:string;role:'OWNER'|'GM'|'PLAYER';socket?:Socket;showBoard?:boolean};
export function CampaignAdventure(props:Props){
  return <AdventurePanel key={props.campaignId+props.role} {...props}/>;
}
function AdventurePanel({language,campaignId,role,socket,showBoard=true}:Props){
  const t:Translate=(en,ru)=>language==='ru'?ru:en;
  const path='/api/campaigns/'+campaignId+'/adventure';
  const [view,setView]=useState<CampaignAdventureView|null>(null),[epoch,refresh]=useState(0);
  const [tab,setTab]=useState<'direction'|'materials'|'chronicle'|'sources'>('direction'),[error,setError]=useState('');
  const [busy,setBusy]=useState(false),[selected,select]=useState(''),[search,setSearch]=useState('');
  const dialog=useRef<HTMLDialogElement>(null);
  const [open,setOpen]=useState(false),[filter,setFilter]=useState('all');
  const trigger=useRef<HTMLButtonElement>(null);
  const [width,setWidth]=useState(()=>{
    const saved=Number(localStorage.getItem('everdoor.director.width'));
    return saved>=340&&saved<=740?saved:440;
  });
  const drag=useRef<{x:number;width:number}|null>(null);
  function closePanel(){setOpen(false);trigger.current?.focus();}
  useEffect(()=>{
    if(!open)return;
    const frame=requestAnimationFrame(()=>dialog.current?.focus({preventScroll:true}));
    return ()=>cancelAnimationFrame(frame);
  },[open]);
  const pending=useRef<{key:string;body:string}|null>(null),locked=useRef(false);
  const accepted=useRef<CampaignAdventureView|null>(null);
  const scope=useRef(0),readId=useRef(0),lastRead=useRef(0);
  const mutation=useRef<AbortController|null>(null);
  const reset=useCallback(()=>{
    scope.current++;
    accepted.current=null;
    mutation.current?.abort();
    pending.current=null;
    locked.current=false;
  },[]);
  useEffect(()=>reset,[reset]);
  const read=useCallback(async(signal?:AbortSignal)=>{
    const generation=scope.current,id=++readId.current;
    const response=await api<{adventure:unknown}>(path,signal?{signal}:{});
    if(signal?.aborted || generation!==scope.current)return;
    const result=response.adventure===null?null:campaignAdventureViewSchema.parse(response.adventure);
    const next=role==='PLAYER'&&result?.view==='DIRECTOR'?null:result;
    if(id<lastRead.current)return;
    lastRead.current=id;
    const previous=accepted.current;
    if(next?.view==='DIRECTOR'&&previous?.view==='DIRECTOR'&&previous.version>next.version)return;
    accepted.current=next;
    setView(next);
  },[path,role]);
  useEffect(()=>{
    const reload=()=>refresh(n=>n+1);
    const invalidate=(e:{campaignId:string})=>{if(e.campaignId===campaignId)reload();};
    const disconnect=()=>{reset();setBusy(false);setView(null);setOpen(false);};
    const accessChanged=(e:{campaignId:string})=>{if(e.campaignId===campaignId){disconnect();reload();}};
    socket?.on('membership:changed',accessChanged);socket?.on('membership:removed',accessChanged);
    socket?.on('adventure:changed',invalidate);socket?.on('membership:list_changed',invalidate);socket?.on('connect',reload);socket?.on('disconnect',disconnect);
    window.addEventListener('focus',reload);
    const timer=window.setInterval(()=>{if(!document.hidden && !socket)reload();},15000);
    return ()=>{clearInterval(timer);window.removeEventListener('focus',reload);socket?.off('adventure:changed',invalidate);socket?.off('membership:list_changed',invalidate);socket?.off('membership:changed',accessChanged);socket?.off('membership:removed',accessChanged);socket?.off('connect',reload);socket?.off('disconnect',disconnect);};
  },[socket,campaignId,reset]);
  useEffect(()=>{
    const controller=new AbortController();
    if(socket&&!socket.connected){setView(null);return;}
    const generation=scope.current;
    void read(controller.signal).catch(()=>{if(!controller.signal.aborted&&generation===scope.current){accepted.current=null;setView(null);}});

    return ()=>controller.abort();
  },[read,epoch,socket]);

  if(!view)return null;
  const edit:Edit=async (action:DirectorAction,expectedVersion?:number)=>{
    if(accepted.current?.view!=='DIRECTOR'||locked.current)return false;
    const generation=scope.current,controller=new AbortController();
    mutation.current=controller;
    locked.current=true;setBusy(true);setError('');
    const key=JSON.stringify(action);
    if(pending.current?.key!==key)pending.current={key,body:JSON.stringify({requestId:crypto.randomUUID(),expectedVersion:expectedVersion??accepted.current.version,action})};
    try {
      await api(path+'/commands',{method:'POST',body:pending.current.body,signal:controller.signal});
      if(generation!==scope.current)return false;
      await read(controller.signal);
      if(generation!==scope.current)return false;
      pending.current=null;
      return true;
    } catch(e) {
      if(generation!==scope.current||controller.signal.aborted)return false;
      const code=e instanceof Error?e.message:'';
      if(code==='CONFLICT'){
        pending.current=null;
        try {await read(controller.signal);}catch{if(generation===scope.current){accepted.current=null;setView(null);}}
        if(generation===scope.current)setError(t('The campaign changed. Review it and retry.','Состояние изменилось. Проверьте его и повторите действие.'));
      }else {
        if(!['Failed to fetch','INTERNAL_ERROR'].includes(code))pending.current=null;
        setError(code==='PLAYER_ALREADY_ON_SCENE'?t('This player already has a token on this scene.','У этого игрока уже есть токен на сцене.'):
          t('Could not save. Retry the action.','Не удалось сохранить. Повторите действие.'));
      }
      return false;
    }finally{
      if(generation===scope.current){locked.current=false;mutation.current=null;setBusy(false);}
    }
  };
  const materials=view.view==='DIRECTOR'?view.materials.filter(m=>!m.archived):view.handouts;
  const matches=materials.filter(m=>(m.title+' '+m.publicText).toLocaleLowerCase().includes(search.toLocaleLowerCase())&&
    (filter==='all'||filter==='personal'&&m.personal||filter==='pinned'&&'pinned' in m&&m.pinned||filter===m.kind));
  const current=matches.find(m=>m.id===selected)??matches[0];
  const recaps:PublicMaterial[]=view.chronicle.filter(e=>e.layout).map(e=>({id:e.id,title:e.title,publicText:e.body,layout:e.layout!,kind:'RECAP',
    image:null,stage:null,goals:[],documentTemplate:'DIARY',personal:false}));
  const boardItems=[...materials,...recaps];
  const front=Math.min(100,Math.max(0,...boardItems.map(m=>m.layout?.order??0))+1);
  const managerMaterial=view.view==='DIRECTOR'?view.materials.find(m=>m.id===current?.id):null;
  const choose=(id:string)=>{select(id);setSearch('');setFilter('all');setTab(recaps.some(r=>r.id===id)?'chronicle':'materials');setOpen(true);};
  const installed=view.view==='DIRECTOR'&&view.revision!==null;
  const link=view.view==='DIRECTOR'?(installed?t('Adventure Director','Режиссёр приключения'):t('Campaign materials','Материалы кампании')):t('Adventure journal','Журнал приключения');
  if(view.view==='DIRECTOR'&&!installed&&!materials.length&&!open){
    return showBoard?<section className="adv-entry"><button ref={trigger} onClick={()=>{setTab('sources');setOpen(true);}}>{t('Add to table','Добавить на стол')}</button></section>:null;
  }
  return <section className="adv-entry" data-testid="campaign-adventure"><button ref={trigger} aria-expanded={open} onClick={()=>{refresh(n=>n+1);setOpen(!open);}}>{link}</button>
    {showBoard&&view.view==='DIRECTOR'&&<button className="adv-board-add" onClick={()=>{setTab('sources');setOpen(true);}}>{t('Add to table','Добавить на стол')}</button>}
    {showBoard&&<Board version={view.view==='DIRECTOR'?view.version:0} materials={boardItems} {...(view.view==='DIRECTOR'?{edit}:{})} select={choose} t={t}/>}
    {open&&createPortal(<dialog open ref={dialog} tabIndex={-1} className="adv-dialog adv-dock" aria-label={link}
      style={{width}} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();closePanel();}}}>
      <div role="separator" aria-label={t('Panel width','Ширина панели')} aria-orientation="vertical" aria-valuenow={width} aria-valuemin={340} aria-valuemax={740} tabIndex={0} className="adv-dock-resize"
        onPointerDown={e=>{drag.current={x:e.clientX,width};e.currentTarget.setPointerCapture(e.pointerId);}}
        onPointerMove={e=>{if(drag.current)setWidth(Math.min(740,Math.max(340,drag.current.width+drag.current.x-e.clientX)));}}
        onPointerCancel={()=>{drag.current=null;}}
        onPointerUp={()=>{drag.current=null;localStorage.setItem('everdoor.director.width',String(width));}}
        onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();const w=Math.min(740,Math.max(340,width+(e.key==='ArrowLeft'?24:-24)));setWidth(w);localStorage.setItem('everdoor.director.width',String(w));}}}/>
      <header><div><h2>{link}</h2>{view.view==='DIRECTOR'&&<p>{view.title}{view.revision!==null?' · v'+view.revision:''}</p>}</div>
        <button onClick={closePanel} aria-label={t('Close adventure panel','Закрыть панель приключения')}>×</button></header>
        <nav>{installed&&view.view==='DIRECTOR'&&<button aria-pressed={tab==='direction'} onClick={()=>setTab('direction')}>{t('Direction','Сюжет')}</button>}
          <button aria-pressed={tab==='materials'||(!installed&&tab==='direction')} onClick={()=>setTab('materials')}>{t('Materials','Материалы')}</button>
          <button aria-pressed={tab==='chronicle'} onClick={()=>setTab('chronicle')}>{t('Chronicle','Хроника')}</button>
          {view.view==='DIRECTOR'&&<button aria-pressed={tab==='sources'} onClick={()=>setTab('sources')}>{t('Sources','Источники')}</button>}</nav>
        {error&&<p role="alert">{error}</p>}
        <fieldset className="adv-content" disabled={busy}>
          {tab==='sources'&&view.view==='DIRECTOR'?<SourcePanel onKeep={closePanel} path={path} view={view} t={t} edit={edit}/>:tab==='chronicle'?<Chronicle front={front} entryId={selected} view={view} edit={edit} t={t}/>:tab==='direction'&&installed&&view.view==='DIRECTOR'?
            <Direction view={view} edit={edit} choose={choose} t={t}/>:<div className="adv-materials" data-testid="adventure-handouts">
            <section className="adv-handout-index"><div className="adv-filter"><input aria-label={t('Search materials','Поиск материалов')} placeholder={t('Search materials','Поиск материалов')} value={search} onChange={e=>setSearch(e.target.value)}/>
              <select aria-label={t('Filter materials','Фильтр материалов')} value={filter} onChange={e=>setFilter(e.target.value)}>
                <option value="all">{t('All materials','Все материалы')}</option>
                {view.view==='DIRECTOR'?<option value="pinned">{t('Pinned','Закреплённые')}</option>:<option value="personal">{t('Personal clues','Личные улики')}</option>}
                {[...new Set(materials.map(m=>m.kind))].sort().map(kind=><option key={kind} value={kind}>{term(kind,t)}</option>)}</select></div>
              <div className="adv-results">{matches.map(m=><button key={m.id} aria-pressed={current?.id===m.id} onClick={()=>select(m.id)}><small>{term(m.kind,t)}</small>{m.title}</button>)}</div>
              {!matches.length&&<p>{materials.length?t('No matches','Ничего не найдено'):t('No materials have been shared.','Раскрытых материалов пока нет.')}</p>}</section>
            {managerMaterial&&view.view==='DIRECTOR'?<MaterialEditor front={front} path={path} key={managerMaterial.id}
              material={managerMaterial} members={view.members} related={view.materials.filter(m=>managerMaterial.relatedIds.includes(m.id))} select={choose} version={view.version} edit={edit} t={t}/>:current&&<Handout m={current} t={t}/>}
          </div>}
        </fieldset>
    </dialog>,trigger.current?.closest('.table-layout')?.querySelector('.table-content')??trigger.current?.closest('.app-shell')??document.body)}

  </section>;
}
function Direction({view,edit,choose,t}:{view:DirectorView;edit:Edit;choose:(id:string)=>void;t:Translate}){
  const node=view.nodes.find(n=>n.id===view.currentNodeId)!;
  const [target,set]=useState(node.id),[board,setBoard]=useState('');
  useEffect(()=>{set(node.id);setBoard('');},[node.id]);
  const boards=view.nodes.find(n=>n.id===target)?.boards??[];
  return <section className="adv-direction" data-testid="adventure-director"><article className="adv-sheet">
    <small>{node.chapter||t('Current scene','Текущая сцена')}</small><h3>{node.title}</h3><p>{node.publicText}</p>
    {node.gmNotes&&<aside>{node.gmNotes}</aside>}
    {view.edges.filter(e=>e.from===node.id).map((edge,index)=><div key={index}><button onClick={()=>void edit({type:'ACTIVATE',nodeId:edge.to})}>{edge.title} → {view.nodes.find(n=>n.id===edge.to)?.title}</button>
      {edge.condition&&<p>{edge.condition}</p>}</div>)}
    <form onSubmit={e=>{e.preventDefault();void edit({type:'ACTIVATE',nodeId:target,...(board?{sceneId:board}:{})});}}>
      <label>{t('Jump to scene','Перейти к сцене')}<select value={target} onChange={e=>{set(e.target.value);setBoard('');}}>
        {view.nodes.map(n=><option key={n.id} value={n.id}>{n.title}</option>)}</select></label>
      {boards.length>1&&<label>{t('Map','Карта')}<select value={board||boards[0]?.id} onChange={e=>setBoard(e.target.value)}>
        {boards.map(b=><option key={b.id} value={b.id}>{b.title} · {b.projection==='TOP_DOWN'?'2D':'2.5D'}</option>)}</select></label>}
      <button>{t('Activate scene','Активировать сцену')}</button></form>
  </article><div className="adv-cues">{[
    {name:t('Pinned','Закреплённые'),items:view.materials.filter(m=>!m.archived&&m.pinned)},
    {name:t('Active quests','Активные задания'),items:view.materials.filter(m=>!m.archived&&(m.stage==='IN_PROGRESS'||m.stage==='ACCEPTED'))},
    {name:t('Scene materials','Материалы сцены'),items:view.materials.filter(m=>!m.archived&&node.materials.includes(m.id))},
    {name:t('Prepared encounters','Подготовленные столкновения'),items:view.materials.filter(m=>!m.archived&&m.kind==='ENCOUNTER'&&!m.launched)},
    {name:t('NPCs','Персонажи'),items:view.materials.filter(m=>!m.archived&&m.kind==='NPC')},
  ].filter(group=>group.items.length).map(group=><details open={group.name!==t('NPCs','Персонажи')} key={group.name}><summary>{group.name} <small>{group.items.length}</small></summary>
    {group.items.map(m=><button className="adv-index-card" key={m.id} onClick={()=>choose(m.id)}>{m.title}</button>)}</details>)}
    {view.chronicle.length>0&&<section><h4>{t('Latest entry','Последняя запись')}</h4><p>{view.chronicle.at(-1)?.title}</p></section>}
  </div></section>;
}
