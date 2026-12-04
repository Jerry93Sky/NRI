import { useRef,useState } from 'react';
import type { CardLayout,PublicMaterial } from '@nri/contracts/campaign-adventures';
import { term,type Edit,type Translate } from './labels';

export function Board({materials,edit,select,t}:{materials:PublicMaterial[];edit?:Edit;select:(id:string)=>void;t:Translate}){
  const surface=useRef<HTMLDivElement>(null);
  const [preview,setPreview]=useState<{id:string;layout:CardLayout}|null>(null);
  const drag=useRef<{id:string;layout:CardLayout;x:number;y:number;resize:boolean;updated:CardLayout}|null>(null);
  const items=materials.filter(m=>m.layout);
  if(!items.length)return null;
  return <div ref={surface} className="adv-board" aria-label={t('Lobby board','Стол подготовки')}>
    {items.map(m=>{
      const l=preview?.id===m.id?preview.layout:m.layout!;
      return <div key={m.id} className="adv-board-card" style={{left:l.x+'%',top:l.y+'%',width:l.width+'%',height:l.height+'%',zIndex:l.order}}
        onPointerDown={e=>{
          if(!edit || !(e.target instanceof HTMLElement) || e.target.closest('button:not(.adv-resize)'))return;
          drag.current={id:m.id,layout:l,x:e.clientX,y:e.clientY,resize:e.target.classList.contains('adv-resize'),updated:l};
          e.currentTarget.setPointerCapture(e.pointerId);
        }} onPointerMove={e=>{
          const g=drag.current,b=surface.current?.getBoundingClientRect();if(!b||g?.id!==m.id)return;
          const dx=Math.round(100*(e.clientX-g.x)/b.width),dy=Math.round(100*(e.clientY-g.y)/b.height);
          const base=g.layout;
          g.updated=g.resize?{...base,width:Math.max(10,Math.min(100-base.x,base.width+dx)),height:Math.max(10,Math.min(100-base.y,base.height+dy))}
            :{...base,x:Math.max(0,Math.min(100-base.width,base.x+dx)),y:Math.max(0,Math.min(100-base.height,base.y+dy))};
          setPreview({id:m.id,layout:g.updated});
        }} onPointerCancel={()=>{drag.current=null;setPreview(null);}} onPointerUp={()=>{
          const g=drag.current;drag.current=null;setPreview(null);
          if(edit&&g?.id===m.id&&JSON.stringify(g.layout)!==JSON.stringify(g.updated))void edit({type:'LAYOUT',materialId:m.id,layout:g.updated});
        }}>
        <small>{term(m.kind,t)}</small><button onClick={()=>select(m.id)}>{m.title}</button>
        {edit&&<span className="adv-resize" title={t('Drag to resize','Потяните для изменения размера')}>◢</span>}
      </div>;
    })}
  </div>;
}
