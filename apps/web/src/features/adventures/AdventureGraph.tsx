import { useRef, useState } from 'react';
import { type AdventureDocument, type AdventureKind, type AdventureNode } from '@nri/contracts/adventures';

export type Translate=(en:string,ru:string)=>string;
const types:Record<AdventureKind,[string,string]>={CHAPTER:['Chapter','Глава'],SCENE:['Scene','Сцена'],LOCATION:['Location','Локация'],
  MEETING:['Meeting','Встреча'],EVENT:['Event','Событие'],CHOICE:['Choice','Развилка'],ENCOUNTER:['Encounter','Столкновение'],CLUE:['Clue','Улика'],ENDING:['Ending','Исход']};
export const nodeKindName=(kind:AdventureKind,t:Translate)=>t(...types[kind]);
export function AdventureGraph({doc,selected,onSelect,onMove,t}:{doc:AdventureDocument;selected:string|null;
  onSelect:(id:string)=>void;onMove:(id:string,x:number,y:number)=>void;t:Translate}){
  const [offset,setOffset]=useState<{id:string;x:number;y:number}|null>(null);
  const drag=useRef<{node:AdventureNode;x:number;y:number;pointer:number}|null>(null);
  const container=useRef<HTMLDivElement>(null);
  const [zoom,setZoom]=useState(.85);
  const nodes=doc.nodes.map(n=>offset?.id===n.id?{...n,x:offset.x,y:offset.y}:n);
  const width=Math.max(780,...nodes.map(n=>n.x+235)),height=Math.max(470,...nodes.map(n=>n.y+160));
  return <section className="adv-graph" aria-label={t('Story graph','Сюжетный граф')}>
    <div className="adv-graph-tools"><label>{t('Zoom','Масштаб')} <select value={zoom} onChange={e=>setZoom(Number(e.target.value))}>
      {[.55,.7,.85,1,1.25].map(v=><option key={v} value={v}>{Math.round(v*100)}%</option>)}</select></label></div>
    <div className="adv-scroll" ref={container}><div style={{width:width*zoom,height:height*zoom}}><div className="adv-plane" style={{width,height,transform:'scale('+zoom+')'}}>
      <svg width={width} height={height} aria-hidden="true"><defs><marker id="adv-direction" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8" fill="var(--sage)"/></marker></defs>
        {doc.edges.map(edge=>{const a=nodes.find(n=>n.id===edge.from),b=nodes.find(n=>n.id===edge.to);if(!a||!b)return null;
          const forward=b.x>a.x,ax=a.x+(forward?175:0),bx=b.x+(forward?0:175),ay=a.y+37,by=b.y+37;
          const w=(forward?1:-1)*Math.max(28,Math.min(90,Math.abs(bx-ax)*.6));
          return <path key={edge.id} d={a.id===b.id?'M'+ax+' '+ay+' c-68 -92 245 -92 174 0':
            'M'+ax+' '+ay+' C'+(ax+w)+' '+ay+' '+(bx-w)+' '+by+' '+bx+' '+by} fill="none" stroke="var(--sage)" strokeWidth={a.id===selected||b.id===selected?2.8:1.6} markerEnd="url(#adv-direction)"><title>{edge.title}</title></path>;
        })}</svg>
      {nodes.map(n=><button type="button" className={'adv-node k-'+n.kind} key={n.id} style={{left:n.x,top:n.y}} aria-pressed={selected===n.id}
        onClick={()=>onSelect(n.id)} onPointerDown={e=>{if(e.button!==0)return;drag.current={node:n,x:e.clientX,y:e.clientY,pointer:e.pointerId};
          e.currentTarget.setPointerCapture(e.pointerId);onSelect(n.id);}}
        onPointerMove={e=>{const d=drag.current;if(!d||d.pointer!==e.pointerId||d.node.id!==n.id)return;
          setOffset({id:n.id,x:Math.round(Math.max(0,Math.min(4000,d.node.x+(e.clientX-d.x)/zoom))),y:Math.round(Math.max(0,Math.min(2400,d.node.y+(e.clientY-d.y)/zoom)))});}}
        onPointerUp={e=>{const d=drag.current;if(!d||d.pointer!==e.pointerId)return;drag.current=null;
          const x=Math.round(Math.max(0,Math.min(4000,d.node.x+(e.clientX-d.x)/zoom))),y=Math.round(Math.max(0,Math.min(2400,d.node.y+(e.clientY-d.y)/zoom)));
          setOffset(null);if(x!==d.node.x||y!==d.node.y)onMove(n.id,x,y);}}
        onPointerCancel={()=>{drag.current=null;setOffset(null);}}
        onKeyDown={e=>{const shifts:Record<string,[number,number]>={ArrowLeft:[-16,0],ArrowRight:[16,0],ArrowUp:[0,-16],ArrowDown:[0,16]};
          const shift=shifts[e.key];if(!shift)return;e.preventDefault();onMove(n.id,Math.max(0,Math.min(4000,n.x+shift[0])),Math.max(0,Math.min(2400,n.y+shift[1])));}}>
        <small>{nodeKindName(n.kind,t)}{n.id===doc.startNodeId?' · '+t('Start','Начало'):''}</small><strong>{n.title}</strong>
      </button>)}
    </div></div></div>
  </section>;
}
