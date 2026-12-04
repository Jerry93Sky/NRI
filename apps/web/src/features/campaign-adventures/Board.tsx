import { useRef,useState } from 'react';
import type { CardLayout,PublicMaterial } from '@nri/contracts/campaign-adventures';
import { term,type Edit,type Translate } from './labels';

export function Board({materials,edit,select,t,version}:{version:number;materials:PublicMaterial[];edit?:Edit;select:(id:string)=>void;t:Translate}){
  const surface=useRef<HTMLDivElement>(null);
  const [preview,setPreview]=useState<{id:string;layout:CardLayout}|null>(null);
  const drag=useRef<{id:string;layout:CardLayout;x:number;y:number;resize:boolean;version:number;updated:CardLayout}|null>(null);
  const items=materials.filter(m=>m.layout);
  const save=(m:PublicMaterial,layout:CardLayout|null,expectedVersion?:number)=>m.kind==='RECAP'?
    edit?.({type:'ENTRY_LAYOUT',entryId:m.id,layout},expectedVersion):edit?.({type:'LAYOUT',materialId:m.id,layout},expectedVersion);
  if(!items.length)return null;
  return <div ref={surface} className="adv-board" aria-label={t('Lobby board','Стол подготовки')}>
    {items.map(m=>{
      const l=preview?.id===m.id?preview.layout:m.layout!;
      return <div key={m.id} className={'adv-board-card board-'+m.kind.toLowerCase()+' sheet-'+(m.documentTemplate??'').toLowerCase()} style={{left:l.x+'%',top:l.y+'%',width:l.width+'%',height:l.height+'%',zIndex:l.order}}
        tabIndex={edit?0:undefined} title={edit?t('Arrow keys move a card. Shift and arrows resize it.','Стрелки перемещают карточку. Shift со стрелками меняет её размер.'):undefined}
        onKeyDown={e=>{
          if(!edit||e.target!==e.currentTarget||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
          e.preventDefault();
          const dx=e.key==='ArrowLeft'?-2:e.key==='ArrowRight'?2:0,dy=e.key==='ArrowUp'?-2:e.key==='ArrowDown'?2:0;
          const layout=e.shiftKey?{...l,width:Math.max(10,Math.min(100-l.x,l.width+dx)),height:Math.max(10,Math.min(100-l.y,l.height+dy))}
            :{...l,x:Math.max(0,Math.min(100-l.width,l.x+dx)),y:Math.max(0,Math.min(100-l.height,l.y+dy))};
          void save(m,layout,version);
        }}
        onPointerDown={e=>{
          if(!edit || !(e.target instanceof HTMLElement) || e.target.closest('button:not(.adv-resize)'))return;
          drag.current={id:m.id,version,layout:l,x:e.clientX,y:e.clientY,resize:e.target.classList.contains('adv-resize'),updated:l};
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
          if(edit&&g?.id===m.id&&JSON.stringify(g.layout)!==JSON.stringify(g.updated))void save(m,g.updated,g.version);
        }}>
        {m.image&&<img src={m.image} alt="" draggable={false}/>}
        <small>{term(m.kind,t)}</small><button className="adv-card-title" onClick={()=>select(m.id)}>{m.title}</button>
        <p>{m.publicText}</p>
        {edit&&<div className="adv-card-tools">
          <button title={t('Bring forward','На передний план')} aria-label={t('Bring forward','На передний план')+' · '+m.title}
            onClick={()=>void save(m,{...l,order:Math.min(100,Math.max(...items.map(item=>item.layout!.order))+1)})}>↑</button>
          <button title={t('Remove from board','Убрать со стола')} aria-label={t('Remove from board','Убрать со стола')+' · '+m.title} onClick={()=>void save(m,null)}>×</button></div>}
        {edit&&<span className="adv-resize" title={t('Drag to resize','Потяните для изменения размера')}>◢</span>}
      </div>;
    })}
  </div>;
}
