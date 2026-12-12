import { useEffect, useRef, useState } from 'react';
import './workspaceMenu.css';

const uuid = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const projectRoute = new RegExp('^#(?:adventures|maps|master-studio|rulesets|characters)/'+uuid+'$');
const campaignRoute = new RegExp('^#campaigns/('+uuid+')(?:/(table|characters))?$');
type Visit = {path:string;title:string;favorite:boolean};

export function leaveWorkspace(ru:boolean) {
  return !document.querySelector('[data-workspace-dirty="true"]') || window.confirm(ru
    ? 'В редакторе есть несохранённые изменения. Покинуть его?' : 'This editor has unsaved changes. Leave it?');
}
// A traversed history entry already has its URL when popstate fires. Keep the
// dirty editor mounted if the author cancels. Links use the same decision.
export function useWorkspaceGuard(ru:boolean) {
  useEffect(()=>{
    let draftUrl='',approvedUrl='',navigationType='';
    const navigation=(window as Window & {navigation?:EventTarget}).navigation;
    const track=(event:Event)=>{
      const move=event as Event & {navigationType:string;destination:{url:string;sameDocument:boolean}};
      navigationType=move.navigationType;
      if(move.navigationType!=='traverse'||!move.destination.sameDocument||!event.cancelable||!dirty())return;
      if(leaveWorkspace(ru))approvedUrl=move.destination.url;
      else event.preventDefault();
    };
    navigation?.addEventListener('navigate',track);
    const dirty=()=>!!document.querySelector('[data-workspace-dirty="true"]');
    const sync=()=>{draftUrl=dirty()?location.href:'';};
    const observer=new MutationObserver(sync);
    observer.observe(document.body,{subtree:true,attributes:true,attributeFilter:['data-workspace-dirty']});
    sync();
    const traverse=(event:PopStateEvent)=>{
      if(approvedUrl===location.href){approvedUrl='';return;}
      if(navigation && navigationType!=='traverse')return;
      if(!draftUrl||draftUrl===location.href||!dirty()||leaveWorkspace(ru))return;
      event.stopImmediatePropagation();
      history.pushState(null,'',draftUrl);
    };
    const click=(event:MouseEvent)=>{
      if(event.defaultPrevented||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||event.button!==0)return;
      const link=(event.target as Element)?.closest?.('a[href]');
      if(!(link instanceof HTMLAnchorElement)||link.target==='_blank')return;
      if(link.origin!==location.origin||link.pathname!==location.pathname||link.hash===location.hash)return;
      if(!leaveWorkspace(ru)){event.preventDefault();event.stopImmediatePropagation();}
      else approvedUrl=link.href;
    };
    const unload=(event:BeforeUnloadEvent)=>{if(dirty()){event.preventDefault();event.returnValue='';}};
    document.addEventListener('click',click,true);window.addEventListener('popstate',traverse,true);window.addEventListener('beforeunload',unload);
    return ()=>{observer.disconnect();navigation?.removeEventListener('navigate',track);document.removeEventListener('click',click,true);window.removeEventListener('popstate',traverse,true);window.removeEventListener('beforeunload',unload);};
  },[ru]);
}
function readVisits(key:string):Visit[] {
  try {
    const parsed:unknown=JSON.parse(localStorage.getItem(key)??'[]');
    return Array.isArray(parsed)?parsed.filter((v):v is Visit=>v && typeof v.path==='string' && (projectRoute.test(v.path)||campaignRoute.test(v.path))
      && typeof v.title==='string' && v.title.length<=160 && typeof v.favorite==='boolean').slice(0,40):[];
  } catch {return [];}
}
type Props = {ownerId:string;ru:boolean;campaigns:{campaign:{id:string;title:string}}[];activeCampaign:string|null;table:boolean;character:boolean;prepare?:boolean;returnCampaign?:string|null;mainContexts?:boolean};
export function WorkspaceMenu({ownerId,ru,campaigns,activeCampaign,table,character,prepare=true,returnCampaign=null,mainContexts=false}:Props){
  const key='everdoor.workspace.'+ownerId;
  const [visits,setVisits]=useState<Visit[]>(()=>readVisits(key));
  const [open,setOpen]=useState(false);
  const root=useRef<HTMLDetailsElement>(null);
  const [current,setCurrent]=useState('');
  useEffect(()=>{
    try {localStorage.setItem(key,JSON.stringify(visits));}catch{/* Storage may be disabled. */}
  },[key,visits]);
  useEffect(()=>{
    const capture=()=>{
      const entry=campaigns.find(c=>c.campaign.id===activeCampaign);
      const path=entry?'#campaigns/'+entry.campaign.id+(character?'/characters':table?'/table':''):window.location.hash;
      if(!entry&&!projectRoute.test(path)){setCurrent('');return;}
      const heading=document.querySelector<HTMLElement>('[data-workspace-title][data-workspace-id]');
      const title=entry?.campaign.title || (heading?.dataset.workspaceId===path.split('/')[1] ? heading?.textContent?.trim() : '');
      if(!title){setCurrent('');return;}
      setCurrent(path);
      setVisits(old=>{
        const prior=old.find(v=>v.path===path);
        if(old[0]?.path===path&&prior?.title===title)return old;
        return [{path,title:title.slice(0,160),favorite:prior?.favorite??false},...old.filter(v=>v.path!==path)].slice(0,40);
      });
    };
    let frame=0;
    const queue=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(capture);};
    const observer=new MutationObserver(records=>{
      if(records.some(r=>[...r.addedNodes,r.target].some(n=>n instanceof Element && (n.matches('[data-workspace-title]')||n.querySelector('[data-workspace-title]')))))queue();
    });
    const main=document.querySelector('main');
    if(main)observer.observe(main,{childList:true,subtree:true,characterData:true});
    queue();window.addEventListener('hashchange',queue);window.addEventListener('popstate',queue);
    return()=>{cancelAnimationFrame(frame);observer.disconnect();window.removeEventListener('hashchange',queue);window.removeEventListener('popstate',queue);};
  },[activeCampaign,table,character,campaigns]);
  useEffect(()=>{
    if(!open)return;
    const close=(e:PointerEvent)=>{if(root.current && !root.current.contains(e.target as Node))root.current.open=false;};
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'&&root.current){root.current.open=false;root.current.querySelector('summary')?.focus();}};
    document.addEventListener('pointerdown',close);document.addEventListener('keydown',escape);
    return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',escape);};
  },[open]);
  function pin(path:string){setVisits(old=>old.map(v=>v.path===path?{...v,favorite:!v.favorite}:v));}
  const allowed=visits.filter(v=>{const m=campaignRoute.exec(v.path);return !m||campaigns.some(c=>c.campaign.id===m[1]);});
  const tools=[
    ['#campaigns',ru?'Кампании':'Campaigns'],['#master-studio',ru?'Мастерская ведущего':'Master Studio'],
    ['#adventures',ru?'Конструктор приключений':'Adventure Builder'],['#maps',ru?'Мастерская карт':'Map Studio'],
    ['#item-studio',ru?'Мастерская предметов':'Item Studio'],['#characters',ru?'Личные персонажи':'Character templates'],['#rulesets',ru?'Системы и Homebrew':'Rules and Homebrew'],
  ] as const;
  const link=(href:string,label:string)=> <a key={href} href={href} onClick={e=>{
    if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
    if(root.current)root.current.open=false;
    if(table&&activeCampaign&&href!=='#campaigns'&&!href.startsWith('#campaigns/')){
      const url=new URL(location.href);
      url.hash='campaigns/'+activeCampaign+'/table';
      history.replaceState(null,'',url);
    }
    if(location.hash===href){e.preventDefault();window.dispatchEvent(new Event('hashchange'));}
  }}>{label}</a>;
  const rows=(entries:Visit[])=>entries.map(v=><div className="workspace-visit" key={v.path}>{link(v.path,v.title)}
    <button type="button" aria-pressed={v.favorite} aria-label={(v.favorite?(ru?'Убрать из избранного':'Unpin'):(ru?'В избранное':'Pin'))+' · '+v.title} onClick={()=>pin(v.path)}>{v.favorite?'★':'☆'}</button></div>);
  return <details className="workspace-menu" ref={root} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary aria-label={ru?'Навигация по мастерским':'Workspace navigation'}><span aria-hidden="true">☰</span> {mainContexts ? (ru?'Подготовка':'Preparation') : (ru?'Мастерские':'Workspaces')}</summary>
    {open&&<nav aria-label={ru?'Рабочие пространства':'Workspaces'}>
      {returnCampaign&&campaigns.some(c=>c.campaign.id===returnCampaign)&&link('#campaigns/'+returnCampaign+'/table',ru?'Вернуться на игровой стол':'Return to tabletop')}
      <div className="workspace-links">{link(tools[0][0],tools[0][1])}
        {!prepare && mainContexts && link('#characters',ru?'Личные персонажи':'Character templates')}
        {prepare&&(table?<details><summary>{ru?'Подготовка':'Preparation'}</summary>{tools.slice(1).map(([href,label])=>link(href,label))}</details>
          :tools.slice(1).map(([href,label])=>link(href,label)))}
      </div>
      {current&&allowed.some(v=>v.path===current)&&<button className="workspace-pin" aria-pressed={!!allowed.find(v=>v.path===current)?.favorite} onClick={()=>pin(current)}>
        {allowed.find(v=>v.path===current)?.favorite?(ru?'Убрать текущий проект из избранного':'Unpin current project'):(ru?'В избранное текущий проект':'Pin current project')}</button>}
      {allowed.some(v=>v.favorite)&&<section><h2>{ru?'Избранное':'Favorites'}</h2>{rows(allowed.filter(v=>v.favorite))}</section>}
      {allowed.length>0&&<section><h2>{ru?'Недавно открыты':'Recently opened'}</h2>{rows(allowed.slice(0,6))}</section>}
    </nav>}
  </details>;
}
