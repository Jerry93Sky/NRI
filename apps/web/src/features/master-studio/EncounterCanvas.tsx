import { useEffect, useMemo, useRef, useState } from 'react';
import { renderMapSvg } from '@nri/contracts/map-art';
import { fitMapPoint, mapProjectPoint, mapUnprojectPoint, projectedMapBounds, type MapDocument } from '@nri/contracts/map-studio';
import type { Material, MaterialDocument, MaterialRow } from '@nri/contracts/master-studio';
import { api } from '../../services/api';
import { libraryPath, type Localize } from './materialLabels';

type Props={document:MaterialDocument;rows:MaterialRow[];change:(patch:Partial<MaterialDocument>)=>void;t:Localize};
type Placement=MaterialDocument['placements'][number];
type Point={x:number;y:number};
const dragType='application/x-everdoor-encounter';
export function EncounterCanvas({document:d,rows,change,t}:Props) {
  const pin=d.mapPins[0];
  const [retry,setRetry]=useState(0);
  const [map,setMap]=useState<MapDocument|null>(null),[failed,setFailed]=useState(false);
  const [source,setSource]=useState(''),[selected,setSelected]=useState(''),[hidden,setHidden]=useState(false);
  const [zoom,setZoom]=useState(1),[pan,setPan]=useState<Point>({x:0,y:0}),[panTool,setPanTool]=useState(false);
  const [preview,setPreview]=useState(false),[notice,setNotice]=useState(''),[placing,setPlacing]=useState(false);
  const [ghost,setGhost]=useState<Point|null>(null);
  const paletteDrag=useRef<{key:string;title:string;start:Point;moved:boolean}|null>(null);
  const [dragBadge,setDragBadge]=useState<{title:string;at:Point}|null>(null);
  const suppressClick=useRef(false);
  const svg=useRef<SVGSVGElement>(null),drag=useRef<{id:string;start:Point;pan:Point;offset:Point;moved:boolean}|null>(null);
  const fresh=useRef({d,change});fresh.current={d,change};
  const alive=useRef(false);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
  useEffect(()=>{
    const c=new AbortController();setMap(null);setFailed(false);setPan({x:0,y:0});setZoom(1);
    if(pin)void api<{document:MapDocument}>('/api/map-studio/projects/'+pin.id+'/revisions/'+pin.revision,{signal:c.signal})
      .then(r=>{if(!c.signal.aborted)setMap(r.document)}).catch(()=>{if(!c.signal.aborted)setFailed(true)});
    return ()=>c.abort();
  },[pin?.id,pin?.revision,retry]);
  const projection=pin?.projection??'TOP_DOWN';
  const art=useMemo(()=>map?'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(renderMapSvg(map,{projection,studio:!preview,roofs:true,grid:true,standalone:true})):null,[map,projection,preview]);
  if(!pin)return <p>{t('Закрепите карту для расстановки участников.','Pin a map to place participants.')}</p>;
  if(!map||!art)return <p>{failed?t('Карту не удалось открыть','Map unavailable'):t('Загрузка карты…','Loading map…')} {failed&&<button type="button" onClick={()=>setRetry(n=>n+1)}>{t('Повторить загрузку','Retry loading')}</button>}</p>;
  const target=d.placements.find(p=>p.id===selected),objects=rows.filter(r=>!r.archived&&(r.kind==='NPC'||r.kind==='NPC_GROUP'));
  const bounds=projectedMapBounds(map.width,map.height,projection),pad=projection==='DIMETRIC'?120:0;
  const frame={x:bounds.x-pad,y:bounds.y-pad,w:bounds.width+2*pad,h:bounds.height+2*pad};
  const width=frame.w/zoom,height=frame.h/zoom;
  const view=[frame.x+(frame.w-width)/2+pan.x,frame.y+(frame.h-height)/2+pan.y,width,height];
  const world=(clientX:number,clientY:number)=>{
    const matrix=svg.current?.getScreenCTM();if(!matrix)return null;
    const projected=new DOMPoint(clientX,clientY).matrixTransform(matrix.inverse());
    return fitMapPoint(mapUnprojectPoint(projected,projection),map,false);
  };
  const update=(patch:Partial<Placement>)=>{if(target)change({placements:d.placements.map(p=>p.id===target.id?{...p,...patch}:p)})};
  const remove=()=>{change({placements:d.placements.filter(p=>p.id!==selected)});setSelected('')};
  const duplicate=()=>{if(!target||d.placements.length>=48)return;const next={...target,id:crypto.randomUUID(),...fitMapPoint({x:target.x+28,y:target.y+28},map,false)};
    change({placements:[...d.placements,next]});setSelected(next.id)};
  async function place(key:string,at:Point) {
    if(!pin||!map||placing||preview)return;
    const make=(label:string,kind:Placement['kind'],npc:Placement['npc']):Placement=>({id:crypto.randomUUID(),label,kind,npc,hidden:kind!=='SPAWN'&&hidden,...at});
    const row=objects.find(r=>r.id===key);
    setPlacing(true);setNotice('');
    try {
      let additions:Placement[];
      if(row?.kind==='NPC_GROUP'){
        const {material}=await api<{material:Material}>(libraryPath+'/'+row.id+'/revisions/'+row.revision);
        if(!material.links.length){setNotice(t('В группе пока нет участников.','This group has no members yet.'));return}
        const members=await Promise.all(material.links.map(p=>api<{material:Material}>(libraryPath+'/'+p.id+'/revisions/'+p.revision)));
        additions=members.flatMap(({material:m},i)=>m.kind==='NPC'?[{...make(m.title,'NPC',{id:m.id,revision:m.revision}),...fitMapPoint({x:at.x+i%4*40,y:at.y+Math.floor(i/4)*40},map,false)}]:[]);
      } else if(row)additions=[make(row.title,'NPC',{id:row.id,revision:row.revision})];
      else if(key==='decor')additions=[make(t('Декорация','Scenery'),'DECOR',null)];
      else if(key==='')additions=[make(t('Появление игрока','Player spawn'),'SPAWN',null)];
      else return;
      const latest=fresh.current;
      if(!alive.current||latest.d.mapPins[0]?.id!==pin.id||latest.d.mapPins[0]?.revision!==pin.revision)return;
      if(latest.d.placements.length+additions.length>48){setNotice(t('На карте помещается до 48 меток.','A map supports up to 48 markers.'));return}
      latest.change({placements:[...latest.d.placements,...additions]});setSelected(additions[0]?.id??'');
    }catch{setNotice(t('Не удалось открыть группу. Проверьте соединение и версии участников.','Could not open group. Check the connection and pinned members.'))}
    finally{if(alive.current)setPlacing(false)}
  }
  const sources=[{id:'',title:t('Точка появления игрока','Player spawn point')},{id:'decor',title:t('Декорация','Scenery')},...objects];
  return <section className="ms-encounter"><header><h3>{t('Расстановка','Encounter placement')}</h3>
    <div className="ms-actions"><button type="button" aria-pressed={preview} onClick={()=>{setPreview(!preview);setSelected('')}}>{t('Вид игроков','Player view')}</button>
      <button type="button" aria-pressed={panTool} onClick={()=>setPanTool(!panTool)}>{t('Панорама','Pan')}</button>
      <button type="button" aria-label={t('Уменьшить','Zoom out')} disabled={zoom<=.5} onClick={()=>setZoom(Math.max(.5,zoom-.25))}>−</button>
      <button type="button" title={t('Вписать карту','Fit map')} onClick={()=>{setPan({x:0,y:0});setZoom(1)}}>{Math.round(zoom*100)}%</button>
      <button type="button" aria-label={t('Увеличить','Zoom in')} disabled={zoom>=4} onClick={()=>setZoom(Math.min(4,zoom+.25))}>+</button>
      <button type="button" onClick={()=>{setPan({x:0,y:0});change({mapPins:[{...pin,projection:projection==='TOP_DOWN'?'DIMETRIC':'TOP_DOWN'}]})}}>{projection==='TOP_DOWN'?'2D → 2.5D':'2.5D → 2D'}</button>
    </div></header>
    {!preview&&<div className="ms-palette" aria-label={t('Палитра участников','Participant palette')}>{sources.map(s=><button type="button" key={s.id} disabled={placing}
      aria-pressed={source===s.id&&!target} onPointerDown={e=>{if(e.button!==0)return;paletteDrag.current={key:s.id,title:s.title,start:{x:e.clientX,y:e.clientY},moved:false};e.currentTarget.setPointerCapture(e.pointerId)}}
      onPointerMove={e=>{const drag=paletteDrag.current;if(!drag)return;
        if(Math.hypot(e.clientX-drag.start.x,e.clientY-drag.start.y)>4)drag.moved=true;
        if(drag.moved)setDragBadge({title:drag.title,at:{x:e.clientX,y:e.clientY}})}}
      onPointerCancel={()=>{paletteDrag.current=null;setDragBadge(null)}}
      onPointerUp={e=>{const drag=paletteDrag.current;paletteDrag.current=null;setDragBadge(null);
        if(!drag?.moved)return;suppressClick.current=true;
        const under=document.elementFromPoint(e.clientX,e.clientY);if(under&&svg.current?.contains(under)){
          const p=world(e.clientX,e.clientY);if(p)void place(drag.key,p);
        }}}
      onClick={()=>{if(suppressClick.current){suppressClick.current=false;return}setSource(s.id);setSelected('')}}>{s.title}</button>)}</div>}
    {dragBadge&&<span className="ms-drag-badge" style={{left:dragBadge.at.x+14,top:dragBadge.at.y+12}}>{dragBadge.title}</span>}
    <svg data-testid="encounter-canvas" ref={svg} tabIndex={0} role="application" aria-label={t('Карта столкновения','Encounter map')} viewBox={view.join(' ')}
      onDragOver={e=>{if(!preview&&e.dataTransfer.types.includes(dragType)){e.preventDefault();e.dataTransfer.dropEffect='copy'}}}
      onDrop={e=>{e.preventDefault();const pos=world(e.clientX,e.clientY),key=e.dataTransfer.getData(dragType);if(pos&&key)void place(key==='spawn'?'':key,pos)}}
      onPointerDown={e=>{if(e.button!==0&&e.button!==1)return;const pos=world(e.clientX,e.clientY);if(!pos)return;
        const id=(e.target as Element).closest('[data-marker]')?.getAttribute('data-marker')??'';
        const marker=d.placements.find(p=>p.id===id);const tool=panTool||e.button===1?'pan':preview?'preview':id;
        if(marker&&!preview&&!panTool)setSelected(id);svg.current?.focus();svg.current?.setPointerCapture(e.pointerId);
        drag.current={id:tool,start:{x:e.clientX,y:e.clientY},pan,offset:{x:(marker?.x??pos.x)-pos.x,y:(marker?.y??pos.y)-pos.y},moved:false};}}
      onPointerMove={e=>{const state=drag.current;if(!state)return;const dx=e.clientX-state.start.x,dy=e.clientY-state.start.y;
        if(Math.hypot(dx,dy)>3)state.moved=true;if(!state.moved)return;
        if(state.id==='pan'){const scale=svg.current?.getScreenCTM()?.a??1;setPan({x:state.pan.x-dx/scale,y:state.pan.y-dy/scale})}
        else if(state.id&&state.id!=='preview'){const p=world(e.clientX,e.clientY);if(p)setGhost(fitMapPoint({x:p.x+state.offset.x,y:p.y+state.offset.y},map,false))}}}
      onPointerCancel={()=>{drag.current=null;setGhost(null)}}
      onPointerUp={e=>{const state=drag.current;drag.current=null;setGhost(null);if(!state||state.id==='pan'||preview)return;
        const p=world(e.clientX,e.clientY);if(!p)return;
        if(state.id&&state.moved){const at=fitMapPoint({x:p.x+state.offset.x,y:p.y+state.offset.y},map,false);
          change({placements:d.placements.map(v=>v.id===state.id?{...v,...at}:v)})}
        else if(!state.id&&!state.moved){if(target)update(p);else void place(source,p)}}}
      onKeyDown={e=>{if(!target||preview)return;if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();remove()}
        if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='d'){e.preventDefault();duplicate()}
        const delta:Record<string,Point>={ArrowLeft:{x:-1,y:0},ArrowRight:{x:1,y:0},ArrowUp:{x:0,y:-1},ArrowDown:{x:0,y:1}};
        const v=delta[e.key];if(v){e.preventDefault();update(fitMapPoint({x:target.x+v.x*(e.shiftKey?30:5),y:target.y+v.y*(e.shiftKey?30:5)},map,false))}}}>
      <image href={art} x={frame.x} y={frame.y} width={frame.w} height={frame.h}/>
      {d.placements.map((p,i)=>{if(preview&&p.hidden)return null;
        const at=mapProjectPoint(p.id===selected&&ghost?ghost:p,projection),r=Math.max(frame.w,frame.h)/50*(p.scale??1);
        const color=p.hidden?'#654168':p.allegiance==='HOSTILE'?'#9c393b':p.allegiance==='ALLY'?'#367869':p.kind==='SPAWN'?'#3c6476':p.kind==='DECOR'?'#6c6340':'#96512f';
        return <g key={p.id} data-marker={p.id} transform={'translate('+at.x+' '+at.y+')'}><title>{p.label}</title><g transform={'rotate('+(p.rotation??0)+')'}>
          <circle r={r} fill={color} stroke={p.id===selected?'#fff':'#ebc98e'} strokeWidth={r/6}/>
          <path d={'M0 '+(-r*.86)+' l'+r*.24+' '+r*.26+' h'+(-r*.48)+'Z'} fill="#ffe2af"/></g>
          <text y={r*.35} fontSize={r} textAnchor="middle" fill="white">{p.kind==='DECOR'?'◆':i+1}</text></g>})}
    </svg>
    {notice&&<p role="alert">{notice}</p>}
    {!preview&&<><div className="ms-row"><label>{t('Участник','Participant')}<select aria-label={t('Участник','Participant')} value={source} onChange={e=>{setSource(e.target.value);setSelected('')}}>{sources.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
      <label>{t('Метка','Marker')}<select aria-label={t('Метка','Marker')} value={target?.id??''} onChange={e=>setSelected(e.target.value)}><option value="">{t('Новая метка','New marker')}</option>
        {d.placements.map((p,i)=><option key={p.id} value={p.id}>{i+1}. {p.label}</option>)}</select></label>
      <label className="ms-check"><input type="checkbox" checked={target?target.hidden:hidden} disabled={target?target.kind==='SPAWN':!source} onChange={e=>target?update({hidden:e.target.checked}):setHidden(e.target.checked)}/>{t('Скрыт от игроков','Hidden from players')}</label>
      {!target&&<button type="button" disabled={placing||d.placements.length>=48} onClick={()=>void place(source,{x:map.width/2,y:map.height/2})}>{t('Разместить в центре','Place at center')}</button>}</div>
      {target&&<div className="ms-marker-inspector"><label>{t('Имя метки','Marker name')}<input maxLength={120} value={target.label} onChange={e=>update({label:e.target.value})}/></label>
        <label>{t('Сторона','Side')}<select aria-label={t('Сторона','Side')} value={target.allegiance??'NEUTRAL'} onChange={e=>update({allegiance:e.target.value as Placement['allegiance']})}>
          <option value="NEUTRAL">{t('Нейтральная','Neutral')}</option><option value="ALLY">{t('Союзники','Allies')}</option><option value="HOSTILE">{t('Противники','Hostiles')}</option></select></label>
        <label>{t('Поворот','Rotation')}<input type="range" min={-180} max={180} step={15} value={target.rotation??0} onChange={e=>update({rotation:Number(e.target.value)})}/></label>
        <label>{t('Размер','Size')}<input type="range" min={.5} max={3} step={.25} value={target.scale??1} onChange={e=>update({scale:Number(e.target.value)})}/></label>
        <label>X<input type="number" min={0} max={map.width} value={target.x} onChange={e=>update(fitMapPoint({x:Number(e.target.value),y:target.y},map,false))}/></label>
        <label>Y<input type="number" min={0} max={map.height} value={target.y} onChange={e=>update(fitMapPoint({x:target.x,y:Number(e.target.value)},map,false))}/></label>
        {target.npc&&<a href={'#master-studio/'+target.npc.id}>{t('Открыть NPC','Open NPC')} ↗</a>}
        <button type="button" onClick={duplicate}>{t('Дублировать метку','Duplicate marker')}</button><button type="button" onClick={remove}>{t('Убрать метку','Remove marker')}</button></div>}</>}
  </section>;
}
