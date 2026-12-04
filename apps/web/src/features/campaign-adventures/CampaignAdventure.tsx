import { useCallback,useEffect,useRef,useState } from 'react';
import type { Socket } from 'socket.io-client';
import { campaignAdventureViewSchema,type CampaignAdventureView,type DirectorAction,type DirectorView } from '@nri/contracts/campaign-adventures';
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
  const [tab,setTab]=useState<'direction'|'materials'|'chronicle'>('direction'),[error,setError]=useState('');
  const [busy,setBusy]=useState(false),[selected,select]=useState(''),[search,setSearch]=useState('');
  const dialog=useRef<HTMLDialogElement>(null);
  const [open,setOpen]=useState(false);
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
    const timer=window.setInterval(()=>{if(!document.hidden && (!socket || open))reload();},15000);
    return ()=>{clearInterval(timer);window.removeEventListener('focus',reload);socket?.off('adventure:changed',invalidate);socket?.off('membership:list_changed',invalidate);socket?.off('membership:changed',accessChanged);socket?.off('membership:removed',accessChanged);socket?.off('connect',reload);socket?.off('disconnect',disconnect);};
  },[socket,campaignId,open,reset]);
  useEffect(()=>{
    const controller=new AbortController();
    if(socket&&!socket.connected){setView(null);return;}
    const generation=scope.current;
    void read(controller.signal).catch(()=>{if(!controller.signal.aborted&&generation===scope.current){accepted.current=null;setView(null);}});

    return ()=>controller.abort();
  },[read,epoch,socket]);
  useEffect(()=>{if(open)dialog.current?.showModal();else dialog.current?.close();},[open,view===null]);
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
  const materials=view.view==='DIRECTOR'?view.materials:view.handouts;
  const current=materials.find(m=>m.id===selected)??materials[0];
  const managerMaterial=view.view==='DIRECTOR'?view.materials.find(m=>m.id===current?.id):null;
  const choose=(id:string)=>{select(id);setTab('materials');setOpen(true);};
  const link=view.view==='DIRECTOR'?t('Adventure Director','Режиссёр приключения'):t('Adventure journal','Журнал приключения');
  return <section className="adv-entry" data-testid="campaign-adventure"><button onClick={()=>{refresh(n=>n+1);setOpen(true);}}>{link}</button>
    {showBoard&&<Board materials={materials} {...(view.view==='DIRECTOR'?{edit}:{})} select={choose} t={t}/>}
    <dialog ref={dialog} className="adv-dialog" aria-label={link} onClose={()=>setOpen(false)}>
      {open&&<><header><div><h2>{link}</h2>{view.view==='DIRECTOR'&&<p>{view.title} · v{view.revision}</p>}</div>
        <button onClick={()=>setOpen(false)} aria-label={t('Close adventure panel','Закрыть панель приключения')}>×</button></header>
        <nav>{view.view==='DIRECTOR'&&<button aria-pressed={tab==='direction'} onClick={()=>setTab('direction')}>{t('Direction','Сюжет')}</button>}
          <button aria-pressed={tab==='materials'||(view.view==='PLAYER'&&tab==='direction')} onClick={()=>setTab('materials')}>{t('Materials','Материалы')}</button>
          <button aria-pressed={tab==='chronicle'} onClick={()=>setTab('chronicle')}>{t('Chronicle','Хроника')}</button></nav>
        {error&&<p role="alert">{error}</p>}
        <fieldset className="adv-content" disabled={busy}>
          {tab==='chronicle'?<Chronicle view={view} edit={edit} t={t}/>:tab==='direction'&&view.view==='DIRECTOR'?
            <Direction view={view} edit={edit} choose={choose} t={t}/>:<div className="adv-materials" data-testid="adventure-handouts">
            <section><input aria-label={t('Search materials','Поиск материалов')} placeholder={t('Search materials','Поиск материалов')} value={search} onChange={e=>setSearch(e.target.value)}/>
              {materials.filter(m=>m.title.toLocaleLowerCase().includes(search.toLocaleLowerCase())).map(m=>
                <button key={m.id} aria-pressed={current?.id===m.id} onClick={()=>select(m.id)}><small>{term(m.kind,t)}</small>{m.title}</button>)}
              {!materials.length&&<p>{t('No materials have been shared.','Раскрытых материалов пока нет.')}</p>}</section>
            {managerMaterial&&view.view==='DIRECTOR'?<MaterialEditor key={managerMaterial.id}
              material={managerMaterial} members={view.members} related={view.materials.filter(m=>managerMaterial.relatedIds.includes(m.id))} select={choose} version={view.version} edit={edit} t={t}/>:current&&<article className="adv-sheet">
                <small>{term(current.kind,t)}</small><h3>{current.title}</h3>{current.image&&<img src={current.image} alt={current.title}/>}<p>{current.publicText}</p>
                {current.stage&&<p>{term(current.stage,t)}</p>}</article>}
          </div>}
        </fieldset>
      </>}
    </dialog>
  </section>;
}
function Direction({view,edit,choose,t}:{view:DirectorView;edit:Edit;choose:(id:string)=>void;t:Translate}){
  const node=view.nodes.find(n=>n.id===view.currentNodeId)!;
  const [target,set]=useState(node.id),[board,setBoard]=useState('');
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
  </article><div>{view.materials.filter(m=>node.materials.includes(m.id)||m.stage==='IN_PROGRESS'||m.stage==='ACCEPTED').map(m=>
    <button className="adv-index-card" key={m.id} onClick={()=>choose(m.id)}><small>{term(m.kind,t)}</small>{m.title}</button>)}</div></section>;
}
