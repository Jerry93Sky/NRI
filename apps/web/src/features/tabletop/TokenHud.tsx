import {useEffect,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import {api} from '../../services/api';
import {useTranslation} from 'react-i18next';
import type {PublicToken} from '@nri/contracts';
import type {ScenePoint} from '@nri/contracts/geometry';

export type TokenPick={ids:string[];x:number;y:number;scope:string};
export type BoardProjection={world:(p:ScenePoint)=>ScenePoint;screen:(p:ScenePoint)=>ScenePoint};
export function TokenHud({pick,tokens,grid,snap,units,label,projection,editable,manage,close,move,controls,choose}:{
  pick:TokenPick;manage:boolean;tokens:PublicToken[];grid:number;snap:boolean;units:number;label:string;
  projection:BoardProjection;editable:(t:PublicToken)=>boolean;close:()=>void;
  move:(t:PublicToken,x:number,y:number,via:ScenePoint[])=>unknown;controls?:(token:PublicToken, pickTarget: (select: (id: string) => void) => void)=>ReactNode;
  choose?:(id:string)=>void;
}){
  const ru=useTranslation().i18n.language.startsWith('ru');
  const [id,setId]=useState(pick.ids[0]);
  const [route,setRoute]=useState<{version:number;points:ScenePoint[]}|null>(null);
  const [targetPick,setTargetPick]=useState<((id: string) => void) | null>(null);
  const [aligned,setAligned]=useState(snap);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const sending=useRef(false);
  const token=tokens.find(t=>t.id===id);
  useEffect(()=>{
    function escape(e:KeyboardEvent){
      if(e.key==='Escape'&&!sending.current&&!document.querySelector('dialog[open]')){
        e.preventDefault();
        if (targetPick) setTargetPick(null); else close();
      }
    }
    window.addEventListener('keydown',escape);return()=>window.removeEventListener('keydown',escape);
  },[close, targetPick]);
  const [check,setCheck]=useState<'ready'|'checking'|'blocked'|'unknown'>('ready');
  useEffect(()=>{
    const end=route?.points.at(-1);
    if(!manage||!end||!token){setCheck('ready');return;}
    setCheck('checking');const controller=new AbortController();
    const timer=setTimeout(()=>{
      void api('/api/tokens/route-preview',{method:'POST',signal:controller.signal,body:JSON.stringify({tokenId:token.id,
        expectedVersion:token.version,x:end.x,y:end.y,waypoints:route!.points.slice(0,-1)})})
        .then(()=>{if(!controller.signal.aborted)setCheck('ready');}).catch((e:Error)=>{if(!controller.signal.aborted)setCheck(e.message==='MOVE_BLOCKED'?'blocked':'unknown');});
    },150);
    return()=>{clearTimeout(timer);controller.abort();};
  },[manage,route,token?.id,token?.version]);
  if(!token)return null;
  const points=route?[{x:token.x,y:token.y},...route.points]:[];
  const pixels=points.map(p=>projection.screen({x:p.x*grid,y:p.y*grid}));
  const distance=points.reduce((d,p,i)=>i?d+Math.hypot(p.x-points[i-1]!.x,p.y-points[i-1]!.y)*units:d,0);
  const stale=!!route&&route.version!==token.version;
  const canMove=editable(token)&&!token.locked;
  const again=()=>{setRoute({version:token.version,points:[]});setError('');};
  async function confirm(){
    const end=route?.points.at(-1);
    if(!end||!token||!canMove||stale||sending.current)return;
    sending.current=true;setBusy(true);
    try{
      const ok=await move(token,end.x,end.y,route!.points.slice(0,-1));
      if(ok===true)close();else setError(ru?'Маршрут не подтверждён. Исправьте путь или начните заново.':'Route not confirmed. Adjust the path or start again.');
    }finally{sending.current=false;setBusy(false);}
  }
  return <>
    {targetPick && <>
      <svg className="token-route token-target-picker" aria-label={ru ? 'Выбор цели на карте' : 'Map target selection'} onPointerDown={(event) => {
        if (event.button !== 0) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        const world = projection.world({ x: event.clientX - bounds.left, y: event.clientY - bounds.top });
        const target = tokens.filter(candidate => {
          if (candidate.id === id) return false;
          const dx = world.x / grid - candidate.x, dy = world.y / grid - candidate.y;
          const angle = -candidate.rotation * Math.PI / 180;
          const x = dx * Math.cos(angle) - dy * Math.sin(angle), y = dx * Math.sin(angle) + dy * Math.cos(angle);
          return (x / (candidate.width / 2)) ** 2 + (y / (candidate.height / 2)) ** 2 <= 1;
        }).sort((a, b) => b.zIndex - a.zIndex)[0];
        if (target) { targetPick(target.id); setTargetPick(null); }
      }}><rect width="100%" height="100%" fill="transparent" /></svg>
      <aside className="token-target-hint" role="status">{ru ? 'Щёлкните по токену цели' : 'Click the target token'}
        <button type="button" onClick={() => setTargetPick(null)}>{ru ? 'Отмена' : 'Cancel'}</button>
      </aside>
    </>}
    {route&&<svg className="token-route" aria-label={ru?'Маршрут на карте':'Route on map'} onPointerDown={e=>{
      if(busy||stale||!canMove||route.points.length>=33||e.button!==0)return;
      const r=e.currentTarget.getBoundingClientRect(),p=projection.world({x:e.clientX-r.left,y:e.clientY-r.top});
      const cell=(n:number)=>aligned?Math.round(n/grid):Math.round(n/grid*100)/100;
      const point={x:cell(p.x),y:cell(p.y)};
      if(point.x!==points.at(-1)!.x||point.y!==points.at(-1)!.y){setRoute({...route,points:[...route.points,point]});setError('');}
    }}>
      <polyline points={pixels.map(p=>p.x+','+p.y).join(' ')} fill="none" stroke={check==='blocked'?'#ff826d':'#ffd394'} strokeWidth="3" strokeDasharray="7 3"/>
      {pixels.map((p,i)=><circle key={i} cx={p.x} cy={p.y} r="4" fill="#ffe5ae" stroke="#493321"/>)}
    </svg>}
    <section aria-label={ru?'Действия токена':'Token actions'} className="token-hud" hidden={Boolean(targetPick)}
      style={route?{right:8,top:8}:{top:pick.y,'--hud-left':pick.x+'px','--hud-top':pick.y+'px'} as CSSProperties}>
      <header><strong>{token.name}</strong><button aria-label={ru?'Закрыть':'Close'} disabled={busy} onClick={close}>×</button></header>
      {!route&&pick.ids.length>1&&<label>{ru?'Токены в этой точке':'Tokens at this point'} <select value={id} onChange={e=>{setId(e.target.value);choose?.(e.target.value);}}>{pick.ids.map(key=>{const t=tokens.find(v=>v.id===key);return t&&<option key={key} value={key}>{t.name}</option>;})}</select></label>}
      {!route&&canMove&&<button onClick={again}>{ru?'Проложить маршрут':'Plan route'}</button>}
      {!route&&controls?.(token, select => setTargetPick(() => select))}
      {route&&<><output>{distance.toFixed(1)} {label}</output>
        <span>{ru?'Укажите точки пути на карте':'Choose waypoints on the map'}</span>
        <label><input type="checkbox" checked={aligned} onChange={e=>setAligned(e.target.checked)}/> {ru?'По сетке':'Snap to grid'}</label>
        <button disabled={busy||!route.points.length} onClick={()=>{setRoute({...route,points:route.points.slice(0,-1)});setError('');}}>{ru?'Убрать точку':'Remove waypoint'}</button>
        {stale?<button onClick={again}>{ru?'Построить заново':'Replan from current position'}</button>:<button disabled={busy||!canMove||!route.points.length||check==='blocked'||check==='checking'} onClick={()=>void confirm()}>{ru?'Подтвердить ход':'Confirm movement'}</button>}
        {check==='blocked'&&<span role="alert">{ru?'Путь перекрыт':'Path blocked'}</span>}
        {check==='unknown'&&<span role="status">{ru?'Предварительная проверка недоступна':'Preview unavailable'}</span>}
        {error&&<span role="alert">{error}</span>}
      </>}
    </section>
  </>;
}
