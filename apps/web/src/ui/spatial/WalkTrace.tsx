import { useLayoutEffect, useRef } from 'react';
import { movementFeet } from '@nri/contracts/rule-http';
import type { PublicToken } from '@nri/contracts';
import type { TableCanvasProps } from '../TableCanvas';
import type { startBoard } from './renderer';

type Grid=Pick<TableCanvasProps,'snapToGrid'|'gridSize'>;
export function walkCell(n:number,board:Grid){
  return board.snapToGrid?Math.round(n/board.gridSize):Number((n/board.gridSize).toFixed(2));
}

// Project only the straight segment the click will submit. Never infer
// traversability from hidden obstacles or spend movement on pointer hover.
export function WalkTrace({canvas,projection,token,board,scale,ru}:{
  canvas:HTMLCanvasElement;
  projection:ReturnType<typeof startBoard>['projection'];
  token:PublicToken;
  board:TableCanvasProps;
  scale:number|undefined;
  ru:boolean;
}){
  const overlay=useRef<HTMLDivElement>(null);
  const {gridSize,snapToGrid,walkFeet,sceneWidth,sceneHeight}=board;
  const {x,y}=token;
  useLayoutEffect(()=>{
    const layer=overlay.current!;
    const path=layer.querySelector('path')!;
    const end=layer.querySelector('g')!;
    const tag=layer.querySelector('span')!;
    let at:{x:number;y:number}|undefined, frame=0, last='';
    const grid={gridSize,snapToGrid};
    const fmt=new Intl.NumberFormat(ru?'ru':'en',{maximumFractionDigits:2});
    const hide=()=>{layer.hidden=true;last=''};
    function draw(){
      if(!at)return;
      const p=projection.world(at);
      if(p.x<0||p.y<0||p.x>sceneWidth||p.y>sceneHeight){hide();return}
      const target={x:walkCell(p.x,grid),y:walkCell(p.y,grid)};
      const dx=target.x-x,dy=target.y-y;
      if(!dx&&!dy){hide();return}
      const screen=(t:number)=>projection.screen({x:(x+dx*t)*gridSize,y:(y+dy*t)*gridSize});
      const a=screen(0),b=screen(1);
      const key=[target.x,target.y,a.x,a.y,b.x,b.y].join('/');
      if(key===last)return;
      last=key;
      const cells=Math.max(Math.abs(dx),Math.abs(dy));
      const n=Math.min(48,Math.ceil(cells*4));
      let line='M'+a.x+' '+a.y;
      for(let i=1;i<=n;i++){
        const s=screen(i/n);
        line+='L'+s.x+' '+s.y;
      }
      path.setAttribute('d',line);
      end.setAttribute('transform','translate('+b.x+' '+b.y+')');
      const cost=scale===undefined?cells:Math.round(movementFeet({x,y},target,scale)*1e6)/1e6;
      const excess=scale!==undefined&&walkFeet!==undefined?cost-walkFeet:0;
      layer.dataset.over=String(excess>1e-6);
      layer.dataset.cost=String(cost);
      tag.textContent=fmt.format(cost)+(scale===undefined?(ru?' кл.':' cells'):(ru?' фт':' ft'))+
        (excess>1e-6?(ru?' · не хватает ':' · short by ')+fmt.format(excess):'');
      tag.style.left=Math.max(95,Math.min(canvas.clientWidth-95,b.x))+'px';
      tag.style.top=(b.y<56?b.y+24:b.y-48)+'px';
      layer.hidden=false;
    }
    function render(){draw();frame=requestAnimationFrame(render)}
    function leave(){cancelAnimationFrame(frame);frame=0;at=undefined;hide()}
    function hover(e:PointerEvent){
      if(e.buttons){leave();return}
      const rect=canvas.getBoundingClientRect();
      at={x:e.clientX-rect.left,y:e.clientY-rect.top};
      if(!frame)render();
    }
    canvas.addEventListener('pointermove',hover);
    canvas.addEventListener('pointerleave',leave);
    return ()=>{
      leave();
      canvas.removeEventListener('pointermove',hover);
      canvas.removeEventListener('pointerleave',leave);
    };
  },[canvas,projection,x,y,gridSize,snapToGrid,walkFeet,sceneWidth,sceneHeight,scale,ru]);
  return <div ref={overlay} hidden className="walk-trace" aria-hidden="true">
    <svg width="100%" height="100%" stroke="currentColor" fill="none">
      <path strokeWidth="3" strokeDasharray="1 9" strokeLinecap="round"/>
      <g><ellipse rx="17" ry="10" strokeWidth="2"/><ellipse rx="6" ry="3.5" fill="currentColor"/></g>
    </svg>
    <span/>
  </div>;
}
