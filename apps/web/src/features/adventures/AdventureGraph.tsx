import { useEffect,useLayoutEffect,useMemo,useRef,useState, type PointerEvent as ReactPointerEvent, type KeyboardEvent } from 'react';
import { type AdventureDocument, type AdventureNode } from '@nri/contracts/adventures';
import type {MaterialRow} from '@nri/contracts/master-studio';
import {InstrumentIcon} from '../experience/InstrumentIcon';
import { boundedDelta,edgePath,materialArt,nodeBounds,nodeHeight,nodeIcon,nodeKindName,nodeWidth,
  type Camera,type Point,type StorySelection,type Translate } from './graphModel';
export { nodeKindName, type Translate } from './graphModel';
export type GraphAction='copy'|'paste'|'duplicate'|'delete'|'undo'|'redo';
type Props={doc:AdventureDocument;selection:StorySelection;materials:MaterialRow[];viewKey:string;t:Translate;
  onSelect:(s:StorySelection)=>void;onMove:(ids:string[],delta:Point)=>void;onConnect:(from:string,to:string)=>void;
  onDropAsset:(key:string,target:string|null,at:Point)=>void;onAction:(a:GraphAction,point?:Point)=>void;canPaste:boolean};
type Gesture={id:number;start:Point;camera:Camera;kind:'pan'|'move'|'box'|'wire';ids:string[];source:string|null;initial:string[]};
const mime='application/x-everdoor-story';
export const storyDragType=mime;
const element=(target:EventTarget|null)=>target instanceof Element?target:null;
const zoomLimit=(k:number)=>Math.max(.06,Math.min(2.5,k));
export function AdventureGraph({doc,selection,materials,viewKey,t,onSelect,onMove,onConnect,onDropAsset,onAction,canPaste}:Props) {
  const host=useRef<HTMLDivElement>(null),world=useRef<HTMLDivElement>(null),miniview=useRef<SVGRectElement>(null),zoomText=useRef<HTMLOutputElement>(null);
  const box=useRef<HTMLDivElement>(null),wire=useRef<SVGPathElement>(null),gesture=useRef<Gesture|null>(null);
  const camera=useRef<Camera>({x:18,y:30,k:.85}),[tool,setTool]=useState<'pan'|'select'>('pan');
  const [menu,setMenu]=useState<Point|null>(null),[drop,setDrop]=useState<string|null>(null);
  const [pendingWire,setPendingWire]=useState<string|null>(null);
  type Clip={x:number;y:number;right:number;bottom:number};
  const [clip,setClip]=useState<Clip|null>(null),clipCache=useRef<Clip|null>(null);
  const count=useRef(doc.nodes.length);count.current=doc.nodes.length;
  const byId=useMemo(()=>new Map(doc.nodes.map(n=>[n.id,n])),[doc.nodes]);
  const lanes=useMemo(()=>{
    const counts=new Map<string,number>();
    return new Map(doc.edges.map(edge=>{
      const pair=edge.from+'/'+edge.to;
      const lane=counts.get(pair)??0;
      counts.set(pair,lane+1);
      return [edge.id,lane] as const;
    }));
  },[doc.edges]);
  const rows=useMemo(()=>new Map(materials.map(r=>[r.id,r])),[materials]);
  const bounds=useMemo(()=>nodeBounds(doc.nodes),[doc.nodes]);
  const groups=useMemo(()=>{const result=new Map<string,AdventureNode[]>();for(const n of doc.nodes)if(n.chapter){
    const members=result.get(n.chapter)??[];members.push(n);result.set(n.chapter,members);}return [...result].map(([title,nodes])=>({title,nodes,...nodeBounds(nodes)}));},[doc.nodes]);
  const mini={x:bounds.x-60,y:bounds.y-60,w:bounds.w+120,h:bounds.h+120};
  function paint(c:Camera) {
    camera.current=c;if(!world.current||!host.current)return;
    world.current.style.transform='translate('+c.x+'px,'+c.y+'px) scale('+c.k+')';
    if(zoomText.current)zoomText.current.textContent=Math.round(c.k*100)+'%';
    const rect=miniview.current;if(rect){const el=host.current;rect.setAttribute('x',String(-c.x/c.k));rect.setAttribute('y',String(-c.y/c.k));
      rect.setAttribute('width',String(el.clientWidth/c.k));rect.setAttribute('height',String(el.clientHeight/c.k));}
    if(count.current<=75||c.k<.45){if(clipCache.current){clipCache.current=null;setClip(null);}return;}
    const x=-c.x/c.k,y=-c.y/c.k,w=host.current.clientWidth/c.k,h=host.current.clientHeight/c.k,old=clipCache.current;
    if(old&&x>=old.x&&y>=old.y&&x+w<=old.right&&y+h<=old.bottom&&old.right-old.x<3*w)return;
    const next={x:x-w*.45,y:y-h*.45,right:x+w*1.45,bottom:y+h*1.45};
    clipCache.current=next;setClip(next);
  }
  function remember(){try{sessionStorage.setItem(viewKey,JSON.stringify(camera.current));}catch{/* Camera remains usable in memory. */}}
  function fit(items=doc.nodes,centerOnly=false){
    if(!host.current)return;const b=nodeBounds(items),{clientWidth:w,clientHeight:h}=host.current;
    const k=centerOnly?camera.current.k:Math.min(items.length>3?1.85:1.05,zoomLimit(Math.min((w-74)/(b.w+16),(h-105)/(b.h+20))));
    paint({k,x:w/2-(b.x+b.w/2)*k,y:h/2-(b.y+b.h/2)*k});remember();
  }
  function worldPoint(p:Point){const c=camera.current;return{x:(p.x-c.x)/c.k,y:(p.y-c.y)/c.k};}
  function local(x:number,y:number){const r=host.current!.getBoundingClientRect();return{x:x-r.left,y:y-r.top};}
  function zoom(at:Point,k:number){const anchor=worldPoint(at),v=zoomLimit(k);paint({k:v,x:at.x-anchor.x*v,y:at.y-anchor.y*v});}
  useLayoutEffect(()=>{
    let restored=false;try{const c=JSON.parse(sessionStorage.getItem(viewKey)??'null');if(c&&[c.x,c.y,c.k].every(Number.isFinite)&&c.k===zoomLimit(c.k)){paint(c);restored=true;}}catch{/* New view. */}
    if(!restored)fit();const observer=new ResizeObserver(()=>paint(camera.current));observer.observe(host.current!);return()=>observer.disconnect();
  },[viewKey]);
  useLayoutEffect(()=>paint(camera.current),[bounds]);
  useEffect(()=>{
    const el=host.current!;let idle:ReturnType<typeof setTimeout>;
    function scroll(e:WheelEvent){e.preventDefault();zoom(local(e.clientX,e.clientY),camera.current.k*Math.exp(-Math.max(-200,Math.min(200,e.deltaY))*.002));
      clearTimeout(idle);idle=setTimeout(remember,140);}
    el.addEventListener('wheel',scroll,{passive:false});return()=>{el.removeEventListener('wheel',scroll);clearTimeout(idle);remember();};
  },[viewKey]);
  const selected=new Set(selection.nodes);
  const intersects=(x:number,y:number,right:number,bottom:number)=>!clip||right>=clip.x&&bottom>=clip.y&&x<=clip.right&&y<=clip.bottom;
  const visibleNodes=clip?doc.nodes.filter(n=>selected.has(n.id)||intersects(n.x,n.y,n.x+nodeWidth,n.y+nodeHeight)):doc.nodes;
  function nodeAt(el:Element|null){return el?.closest<HTMLElement>('[data-story-node]')?.dataset.storyNode??null;}
  function start(e:ReactPointerEvent<HTMLDivElement>){
    if(e.button!==0&&e.button!==1)return;
    const target=element(e.target);if(target?.closest('.adv-popup'))return;
    setMenu(null);host.current?.focus({preventScroll:true});
    const p=local(e.clientX,e.clientY),id=nodeAt(target),chapter=target?.closest<HTMLElement>('[data-chapter]')?.dataset.chapter;
    const edge=target?.closest<SVGPathElement>('[data-story-edge]')?.dataset.storyEdge;
    let kind:Gesture['kind']='pan',ids=selection.nodes,source:string|null=null;
    if(e.button===0){
      if(pendingWire&&id&&!target?.closest('[data-port]')){onConnect(pendingWire,id);setPendingWire(null);return;}
      if(target?.closest('[data-port]')&&id){kind='wire';source=id;setPendingWire(null);}
      else if(chapter){ids=groups.find(g=>g.title===chapter)?.nodes.map(n=>n.id)??[];onSelect({nodes:ids,edge:null});kind='move';}
      else if(id){
        ids=e.shiftKey?(selected.has(id)?ids.filter(i=>i!==id):[...ids,id]):selected.has(id)?ids:[id];
        onSelect({nodes:ids,edge:null});kind='move';
      }else if(edge){onSelect({nodes:[],edge});return;}
      else if(e.shiftKey||tool==='select')kind='box';
      else {setPendingWire(null);}
    }
    const g={id:e.pointerId,start:p,camera:{...camera.current},kind,ids,source,initial:e.shiftKey?selection.nodes:[]};
    gesture.current=g;e.currentTarget.setPointerCapture(e.pointerId);e.preventDefault();
  }
  function delta(g:Gesture,p:Point){return boundedDelta(g.ids.flatMap(id=>byId.get(id)??[]),{x:(p.x-g.start.x)/g.camera.k,y:(p.y-g.start.y)/g.camera.k});}
  const moveRefs=useRef(new Map<string,HTMLDivElement>()),paths=useRef(new Map<string,SVGGElement>());
  function previewMove(g:Gesture,p:Point,clear=false){
    const d=clear?{x:0,y:0}:delta(g,p),moving=new Set(g.ids);
    for(const id of moving){const el=moveRefs.current.get(id);if(el)el.style.transform=clear?'':'translate('+d.x+'px,'+d.y+'px)';}
    for(const e of doc.edges)if(moving.has(e.from)||moving.has(e.to)){
      const a=byId.get(e.from)!,b=byId.get(e.to)!;const shifted=(v:AdventureNode)=>moving.has(v.id)?{x:v.x+d.x,y:v.y+d.y}:v;
      const shape=edgePath(shifted(a),shifted(b),e.from===e.to,lanes.get(e.id));for(const path of paths.current.get(e.id)?.children??[])if(path.tagName==='path')path.setAttribute('d',shape);
    }
  }
  function moving(e:ReactPointerEvent<HTMLDivElement>){const g=gesture.current;if(!g||g.id!==e.pointerId)return;const p=local(e.clientX,e.clientY);
    if(g.kind==='pan')paint({...g.camera,x:g.camera.x+p.x-g.start.x,y:g.camera.y+p.y-g.start.y});
    if(g.kind==='move')previewMove(g,p);
    if(g.kind==='box'&&box.current)Object.assign(box.current.style,{display:'block',left:Math.min(p.x,g.start.x)+'px',top:Math.min(p.y,g.start.y)+'px',width:Math.abs(p.x-g.start.x)+'px',height:Math.abs(p.y-g.start.y)+'px'});
    if(g.kind==='wire'&&g.source&&wire.current){const a=byId.get(g.source)!,v=worldPoint(p);wire.current.setAttribute('d',edgePath(a,{x:v.x,y:v.y-nodeHeight/2}));}
  }
  function finish(e:ReactPointerEvent<HTMLDivElement>,cancel=false){
    const g=gesture.current;if(!g||g.id!==e.pointerId)return;gesture.current=null;const p=local(e.clientX,e.clientY);
    if(g.kind==='move'){previewMove(g,p,true);const d=delta(g,p);if(!cancel&&(d.x||d.y))onMove(g.ids,d);}
    if(g.kind==='pan')remember();
    if(g.kind==='box'){if(box.current)box.current.style.display='none';if(!cancel){const a=worldPoint(g.start),b=worldPoint(p);
      const ids=doc.nodes.filter(n=>n.x+nodeWidth>=Math.min(a.x,b.x)&&n.x<=Math.max(a.x,b.x)&&n.y+nodeHeight>=Math.min(a.y,b.y)&&n.y<=Math.max(a.y,b.y)).map(n=>n.id);
      onSelect({nodes:[...new Set([...g.initial,...ids])],edge:null});}}
    if(g.kind==='wire'){wire.current?.removeAttribute('d');if(!cancel&&g.source){const id=nodeAt(document.elementFromPoint(e.clientX,e.clientY));
      if(id&&id!==g.source)onConnect(g.source,id);else if(Math.hypot(p.x-g.start.x,p.y-g.start.y)<4)setPendingWire(g.source);}}
    if(host.current?.hasPointerCapture(e.pointerId))host.current.releasePointerCapture(e.pointerId);
  }
  function keys(e:KeyboardEvent){
    const modifier=e.ctrlKey||e.metaKey,k=e.key.toLowerCase();
    const shortcut:GraphAction|undefined=modifier?({c:'copy',v:'paste',d:'duplicate',z:e.shiftKey?'redo':'undo',y:'redo'} as Record<string,GraphAction>)[k]:k==='delete'||k==='backspace'?'delete':undefined;
    if(shortcut){e.preventDefault();onAction(shortcut);return;}
    if(k==='escape'){setMenu(null);setPendingWire(null);onSelect({nodes:[],edge:null});return;}
    if(k==='a'&&modifier){e.preventDefault();onSelect({nodes:doc.nodes.map(n=>n.id),edge:null});return;}
    const direction:Record<string,Point>={ArrowLeft:{x:-12,y:0},ArrowRight:{x:12,y:0},ArrowUp:{x:0,y:-12},ArrowDown:{x:0,y:12}};
    if(direction[e.key]&&selection.nodes.length){e.preventDefault();onMove(selection.nodes,boundedDelta(doc.nodes.filter(n=>selected.has(n.id)),direction[e.key]!));}
  }
  const actionLabels:Record<GraphAction,string>={copy:t('Copy','Копировать'),paste:t('Paste','Вставить'),duplicate:t('Duplicate','Дублировать'),delete:t('Delete','Удалить'),undo:t('Undo','Отменить'),redo:t('Redo','Повторить')};
  function menuAction(action:GraphAction){onAction(action,menu?worldPoint(menu):undefined);setMenu(null);}
  return <section className="adv-graph" aria-label={t('Story graph','Сюжетный граф')}>
    <div className="adv-surface" ref={host} tabIndex={0} role="group" aria-label={t('Graph canvas','Полотно графа')} data-mode={tool} onKeyDown={keys}
      onPointerDown={start} onPointerMove={moving} onPointerUp={finishPointer=>finish(finishPointer)} onPointerCancel={e=>finish(e,true)}
      onContextMenu={e=>{e.preventDefault();const p=local(e.clientX,e.clientY),id=nodeAt(element(e.target));if(id&&!selected.has(id))onSelect({nodes:[id],edge:null});setMenu({x:Math.min(p.x,host.current!.clientWidth-145),y:Math.min(p.y,host.current!.clientHeight-160)});}}
      onDragOver={e=>{if(!e.dataTransfer.types.includes(mime))return;e.preventDefault();e.dataTransfer.dropEffect='copy';setDrop(nodeAt(element(e.target))??'canvas');}}
      onDragLeave={e=>{if(!(e.relatedTarget instanceof Node)||!e.currentTarget.contains(e.relatedTarget))setDrop(null);}}
      onDrop={e=>{e.preventDefault();setDrop(null);const key=e.dataTransfer.getData(mime);if(key)onDropAsset(key,nodeAt(element(e.target)),worldPoint(local(e.clientX,e.clientY)));}}>
      <div className="adv-world" ref={world}>
        {groups.map(g=><div key={g.title} className="adv-chapter" style={{left:g.x-15,top:g.y-31,width:g.w+30,height:g.h+47}}>
          <button type="button" data-chapter={g.title} title={t('Move chapter','Переместить главу')} onKeyDown={e=>{if(e.key==='Enter')onSelect({nodes:g.nodes.map(n=>n.id),edge:null});}}>{g.title} <small>{g.nodes.length}</small></button></div>)}
        <svg className="adv-wires" width="1" height="1" aria-label={t('Transitions','Переходы')}><defs><marker id="adv-arrow" viewBox="0 0 8 8" refX="8" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 8 4 0 8" fill="var(--sage)"/></marker></defs>
          {doc.edges.map(e=>{const a=byId.get(e.from)!,b=byId.get(e.to)!;
            const lane=lanes.get(e.id)??0,margin=Math.min(120,lane*24);
            if(!intersects(Math.min(a.x,b.x)-115,Math.min(a.y,b.y)-80-margin,Math.max(a.x,b.x)+nodeWidth+115,Math.max(a.y,b.y)+nodeHeight+28+margin))return null;
            const d=edgePath(a,b,a.id===b.id,lane);return <g key={e.id} ref={el=>{if(el)paths.current.set(e.id,el);else paths.current.delete(e.id);}} className={selection.edge===e.id?'chosen':''}>
            <path d={d} className="adv-wire-line" markerEnd="url(#adv-arrow)"/><path d={d} className="adv-wire-hit" data-story-edge={e.id} role="button" tabIndex={0} aria-label={e.title+' · '+a.title+' → '+b.title}
              onKeyDown={k=>{if(k.key==='Enter')onSelect({nodes:[],edge:e.id});}}><title>{e.title}</title></path></g>;})}
          <path ref={wire} className="adv-wire-pending"/></svg>
        {visibleNodes.map(n=>{const pin=n.materials.find(p=>{const row=rows.get(p.id);return row&&(row.hasCover||row.hasImage||row.mapPreview);});
          const image=pin?materialArt(rows.get(pin.id)!,pin.revision):null;
          return <div key={n.id} data-story-node={n.id} className={'adv-piece k-'+n.kind+(selected.has(n.id)?' selected':'')+(drop===n.id?' drop':'')}
            style={{left:n.x,top:n.y,width:nodeWidth,height:nodeHeight}} ref={el=>{if(el)moveRefs.current.set(n.id,el);else moveRefs.current.delete(n.id);}}>
            <button type="button" className={'adv-node k-'+n.kind} aria-pressed={selected.has(n.id)} title={n.description||n.title} onClick={e=>{if(!e.detail){if(pendingWire){onConnect(pendingWire,n.id);setPendingWire(null);}else onSelect({nodes:[n.id],edge:null});}}}>
              <span className="adv-node-copy"><small><InstrumentIcon name={nodeIcon(n.kind)}/>{nodeKindName(n.kind,t)}{n.id===doc.startNodeId?' · '+t('Start','Начало'):''}</small><strong>{n.title}</strong></span>
              {image&&<img src={image} alt="" draggable={false} loading="lazy"/>}</button>
            <button data-port="out" className="adv-port" aria-label={t('Connect from ','Связать из узла ')+n.title} title={t('Drag to another node','Перетащите на следующий узел')}
              onClick={e=>{if(!e.detail)setPendingWire(n.id);}}>›</button></div>;})}
      </div>
      <div className="adv-marquee" ref={box}/>
      {drop&&<output className="adv-drophint">{drop==='canvas'?t('Create node here','Создать здесь узел'):t('Attach to this node','Прикрепить к узлу')}</output>}
      {pendingWire&&<output className="adv-drophint">{t('Choose the destination node','Выберите конечный узел')}</output>}
      {menu&&<div className="adv-popup" role="menu" style={{left:menu.x,top:menu.y}}>{(['copy','paste','duplicate','delete'] as const).map(action=>
        <button key={action} role="menuitem" disabled={action==='paste'?!canPaste:!selection.nodes.length&&!selection.edge} onClick={()=>menuAction(action)}>{actionLabels[action]}</button>)}</div>}
    </div>
    <div className="adv-camera" role="toolbar" aria-label={t('Canvas tools','Инструменты холста')}>
      <button title={t('Pan','Панорама')} aria-label={t('Pan','Панорама')} aria-pressed={tool==='pan'} onClick={()=>setTool('pan')}><InstrumentIcon name="hand"/></button>
      <button title={t('Box selection','Выделить область')} aria-label={t('Box selection','Выделить область')} aria-pressed={tool==='select'} onClick={()=>setTool('select')}><InstrumentIcon name="layout"/></button>
      <button aria-label={t('Zoom out','Уменьшить')} onClick={()=>{zoom({x:host.current!.clientWidth/2,y:host.current!.clientHeight/2},camera.current.k/1.2);remember();}}>−</button>
      <output ref={zoomText} aria-label={t('Zoom','Масштаб')}/><button aria-label={t('Zoom in','Увеличить')} onClick={()=>{zoom({x:host.current!.clientWidth/2,y:host.current!.clientHeight/2},camera.current.k*1.2);remember();}}>＋</button>
      <button title={t('Fit graph','Вписать граф')} aria-label={t('Fit graph','Вписать граф')} onClick={()=>fit()}><InstrumentIcon name="expand"/></button>
      <button title={t('Center selection','К выделенному')} aria-label={t('Center selection','К выделенному')} disabled={!selected.size} onClick={()=>fit(doc.nodes.filter(n=>selected.has(n.id)),true)}><InstrumentIcon name="compass"/></button>
    </div>
    {doc.nodes.length>0&&<svg className="adv-minimap" viewBox={[mini.x,mini.y,mini.w,mini.h].join(' ')} aria-label={t('Graph minimap','Мини-карта графа')}
      onPointerDown={e=>{const svg=e.currentTarget,pt=svg.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;const target=pt.matrixTransform(svg.getScreenCTM()!.inverse()),c=camera.current;
        paint({...c,x:host.current!.clientWidth/2-target.x*c.k,y:host.current!.clientHeight/2-target.y*c.k});remember();}}>
      {doc.nodes.map(n=><rect key={n.id} x={n.x} y={n.y} width={nodeWidth} height={nodeHeight} rx="9" className={selected.has(n.id)?'selected':''}/>)}<rect ref={miniview} className="adv-minimap-view"/></svg>}
    {!doc.nodes.length&&<p className="adv-empty-graph">{t('Add the first node, or drag a material here.','Добавьте первый узел или перетащите сюда материал.')}</p>}
  </section>;
}
