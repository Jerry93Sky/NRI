import { useEffect, useMemo, useRef, useState } from 'react';
import { renderMapSvg } from '@nri/contracts/map-art';
import { fitMapPoint, mapProjectPoint, mapUnprojectPoint, projectedMapBounds, type MapDocument } from '@nri/contracts/map-studio';
import type { MaterialDocument, MaterialRow } from '@nri/contracts/master-studio';
import { api } from '../../services/api';
import type { Localize } from './materialLabels';

type Props = {document:MaterialDocument; rows:MaterialRow[]; change:(patch:Partial<MaterialDocument>)=>void; t:Localize};
export function EncounterCanvas({document:d,rows,change,t}:Props) {
  const pin=d.mapPins[0];
  const [map,setMap]=useState<MapDocument|null>(null);
  const [failed,setFailed]=useState(false);
  const [select,setSelect]=useState('');
  const [selected,setSelected]=useState('');
  const [hidden,setHidden]=useState(false);
  const target=d.placements.find(p=>p.id===selected);
  const svg=useRef<SVGSVGElement>(null);
  useEffect(()=>{
    const controller=new AbortController();setMap(null);setFailed(false);
    if(pin) void api<{document:MapDocument}>('/api/map-studio/projects/'+pin.id+'/revisions/'+pin.revision,{signal:controller.signal})
      .then(result=>{if(!controller.signal.aborted)setMap(result.document)}).catch(()=>{if(!controller.signal.aborted)setFailed(true)});
    return ()=>controller.abort();
  },[pin?.id,pin?.revision]);
  const art=useMemo(()=>map && pin ? 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(renderMapSvg(map,{projection:pin.projection,studio:true,roofs:true,grid:true,standalone:true})):null,[map,pin?.projection]);
  if(!pin)return <p>{t('Закрепите карту для расстановки участников.','Pin a map to place participants.')}</p>;
  if(!map || !art)return <p role="status">{failed?t('Карту не удалось открыть','Map unavailable'):t('Загрузка карты…','Loading map…')}</p>;
  const bounds=projectedMapBounds(map.width,map.height,pin.projection);
  const pad=pin.projection==='DIMETRIC'?120:0;
  const frame={x:bounds.x-pad,y:bounds.y-pad,w:bounds.width+2*pad,h:bounds.height+2*pad};
  const move=(x:number,y:number)=>{
    const point=fitMapPoint({x,y},map,false);
    if(target) change({placements:d.placements.map(p=>p.id===target.id?{...p,...point}:p)});
    else {
      const npc=rows.find(r=>r.id===select && r.kind==='NPC');
      const id=crypto.randomUUID();
      change({placements:[...d.placements,{id,label:npc?.title??t('Появление игрока','Player spawn'),kind:npc?'NPC':'SPAWN',
        npc:npc?{id:npc.id,revision:npc.revision}:null,hidden:!!npc&&hidden,...point}]});setSelected(id);
    }
  };
  return <section className="ms-encounter">
    <h3>{t('Расстановка','Encounter placement')}</h3>
    <div className="ms-row"><label>{t('Участник','Participant')}<select aria-label={t('Участник','Participant')} value={select} onChange={e=>{setSelect(e.target.value);setSelected('')}}>
      <option value="">{t('Точка появления игрока','Player spawn point')}</option>
      {rows.filter(r=>r.kind==='NPC' && !r.archived).map(r=><option key={r.id} value={r.id}>{r.title}</option>)}</select></label>
      <label className="ms-check"><input type="checkbox" checked={target?target.hidden:hidden} disabled={target?target.kind==='SPAWN':!select}
        onChange={e=>target?change({placements:d.placements.map(p=>p.id===target.id?{...p,hidden:e.target.checked}:p)}):setHidden(e.target.checked)}/>{t('Скрыт от игроков','Hidden from players')}</label>
    </div>
    <p>{target?t('Нажмите на карту, чтобы переместить выбранную метку.','Click the map to move the selected marker.'):t('Нажмите на карту, чтобы поставить участника.','Click the map to place the participant.')}</p>
    <svg data-testid="encounter-canvas" ref={svg} aria-label={t('Карта столкновения','Encounter map')} viewBox={[frame.x,frame.y,frame.w,frame.h].join(' ')}
      onClick={e=>{const matrix=svg.current?.getScreenCTM();if(!matrix)return;
        const p=mapUnprojectPoint(new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse()),pin.projection);
        if(p.x>=0&&p.x<=map.width&&p.y>=0&&p.y<=map.height)move(Math.round(p.x),Math.round(p.y));}}>
      <image href={art} x={frame.x} y={frame.y} width={frame.w} height={frame.h}/>
      {d.placements.map((p,i)=>{const at=mapProjectPoint(p,pin.projection),r=Math.max(frame.w,frame.h)/55;return <g key={p.id} onClick={e=>{e.stopPropagation();setSelected(p.id)}}>
        <circle cx={at.x} cy={at.y} r={r} fill={p.hidden?'#644362':p.kind==='SPAWN'?'#345e60':'#8c4729'} stroke={p.id===selected?'#fff':'#ebc98e'} strokeWidth={r/5}/>
        <text x={at.x} y={at.y+r/3} fontSize={r} textAnchor="middle" fill="white">{i+1}</text></g>})}
    </svg>
    <div className="ms-row"><label>{t('Метка','Marker')}<select aria-label={t('Метка','Marker')} value={target?.id??''} onChange={e=>setSelected(e.target.value)}>
      <option value="">{t('Новая метка','New marker')}</option>{d.placements.map((p,i)=><option key={p.id} value={p.id}>{i+1}. {p.label}</option>)}</select></label>
      {target&&<><label>X<input type="number" min="0" max={map.width} value={target.x} onChange={e=>move(Number(e.target.value),target.y)}/></label>
        <label>Y<input type="number" min="0" max={map.height} value={target.y} onChange={e=>move(target.x,Number(e.target.value))}/></label>
        <button type="button" onClick={()=>{change({placements:d.placements.filter(p=>p.id!==target.id)});setSelected('')}}>{t('Убрать метку','Remove marker')}</button></>}
      {!target&&<button type="button" disabled={d.placements.length>=48} onClick={()=>move(map.width/2,map.height/2)}>{t('Разместить в центре','Place at center')}</button>}
    </div>
  </section>;
}
