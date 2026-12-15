import { useState } from 'react';
import { houseSchema,moduleLabels,type House,type HousePart,type ModuleName,type Prop } from '@nri/contracts/spatial';
import { houseRecipes } from './houseRecipes';
import { levels,sets,part,leaf,surround,roof,wall } from './houseKit';
import './buildings.css';

type Layer=HousePart['layer'];
const names={Cottage:'Малый дом',Workshop:'Мастерская',Townhouse:'Городской дом',Crosswing:'Дом с крылом',Mercer:'Дом купца',Wayfarer:'Дом с галереей'};
const preview=(name:string)=>'/ford/kit/'+name+'.webp';
export function Buildings({create,items,edit,close,objects,shops}:{
  create:(building:House)=>void;items:Prop[];edit:(p:Prop)=>void;close:()=>void;objects:()=>void;shops:()=>void
}){
  return <aside className="ws-paper ford-tray ed-homes">
    <h2>Здания <button onClick={close}>×</button></h2>
    <button className="ford-open" onClick={()=>create({title:'Мой дом',view:'full',parts:[]})}>＋ Построить с нуля</button>
    <div className="ws-grid">
      {(Object.keys(names) as (keyof typeof names)[]).map(id=>
        <button key={id} data-house={id} onClick={()=>create({title:names[id],view:'full',parts:houseSchema.shape.parts.parse(houseRecipes[id])})}>
          <img className="ford-item" alt="" src={preview(id)}/>{names[id]}<small>{houseRecipes[id].length} деталей</small>
        </button>)}
      <button onClick={shops}><img className="ford-item" alt="" src="/ford/Apothecary.webp"/>Торговые лавки<small>8 вариантов</small></button>
    </div>
    {!!items.length&&<h3>На карте</h3>}
    {items.map(p=><button key={p.id} data-built={p.id} onClick={()=>edit(p)}>{p.house!.title} · {p.house!.parts.length} дет.</button>)}
    <button onClick={objects}>Прежняя коллекция →</button>
  </aside>;
}

type Built=Prop&{house:House};
const step=(n:number,s:number)=>+(Math.round(n/s)*s).toFixed(3);
const activeColor={Ground:'#8b552f',Upper:'#37646d',Garden:'#52622d',Roof:'#853f2b'};
const headings={Ground:'Первый этаж',Upper:'Второй этаж',Roof:'Кровля',Garden:'Фасад и двор'};
export function Architect({prop:p,set,save,close,copy,remove,busy,persisted}:{
  prop:Built;set:(p:Built)=>void;save:()=>void;close:()=>void;copy:()=>void;remove:()=>void;busy:boolean;persisted:boolean
}){
  const h=p.house,parts=h.parts;
  const [layer,level]=useState<Layer>('Ground');
  const [brush,pick]=useState<ModuleName|null>(parts.length?null:'Floor');
  const [angle,turn]=useState(0);
  const [focus,mark]=useState(-1);
  const [warning,warn]=useState('');
  const [past,back]=useState<House[]>([]),[future,ahead]=useState<House[]>([]);
  const [fine,precision]=useState(false);
  const current=parts[focus];
  function update(patch:Partial<House>){set({...p,house:{...h,...patch}})}
  function write(next:HousePart[],i=-1,view=h.view){
    if(next.length>160)return warn('В одном здании помещается до 160 деталей.');
    if(next.length&&!houseSchema.shape.parts.safeParse(next).success)return warn('Деталь выходит за границы плана.');
    warn('');mark(i);back([...past.slice(-39),h]);ahead([]);update({parts:next,view});
  }
  function changeLayer(l:Layer){
    level(l);mark(-1);pick(null);warn('');turn(l==='Roof'?-90:0);
    update({view:l==='Ground'?'ground':l==='Upper'?'open':'full'});
  }
  function attached(entry:HousePart){
    if(!entry.module.includes('Entry'))return -1;
    const hinge=leaf(entry);
    return parts.findIndex(a=>a.module==='DoorLeaf'&&a.layer===entry.layer&&a.xyz.every((v,i)=>Math.abs(v-hinge.xyz[i]!)<.01));
  }
  function replace(i:number,next:HousePart){
    const was=parts[i]!,j=attached(was);
    const out=parts.slice();
    out[i]=next;
    if(j>=0){
      if(next.module.includes('Entry')){
        const door=leaf(next);
        door.yaw=(door.yaw+parts[j]!.yaw-was.yaw)%360;
        out[j]=door;
      }else out.splice(j,1);
    }
    write(out,j>=0&&j<i&&out.length<parts.length?i-1:i);
  }
  function patch(changes:Partial<HousePart>){
    if(current)replace(focus,{...current,...changes});
  }
  function removePart(){
    const j=current?attached(current):-1;
    write(parts.filter((_,i)=>i!==focus&&i!==j));
  }
  function rotate(){
    if(current&&!brush)patch({yaw:(current.yaw+90)%360});else turn((angle+90)%360);
  }
  function select(i:number){mark(i);pick(null);warn('')}
  const size=Math.max(8,Math.ceil(Math.max(0,...parts.map(a=>Math.max(Math.abs(a.xyz[0]),Math.abs(a.xyz[1])))))+1);
  function paint(e:React.MouseEvent<SVGSVGElement>){
    const c=e.currentTarget.getBoundingClientRect();
    let x=((e.clientX-c.left)/c.width*2-1)*size,y=(1-(e.clientY-c.top)/c.height*2)*size;
    if(!brush){
      if(current){
        const s=fine?.1:.5;
        patch({xyz:[step(x,s),step(y,s),current.xyz[2]]});
      }
      return;
    }
    const z=brush==='LeanEnd'||brush==='LeanSlope'?4:layer==='Roof'&&parts.some(a=>a.layer==='Upper')?6.25:layer==='Upper'||layer==='Roof'?3.35:0;
    const a=part(brush,0,0,layer,angle,z);
    if(fine){x=step(x,.1);y=step(y,.1)}
    else if(brush==='Floor'||brush==='Deck'){x=step(x,2);y=step(y-1,2)+1}
    else if(wall(a)||brush==='Post'||brush==='UpperPost'){
      const vertical=angle%180!==0,corner=!wall(a);
      x=vertical||corner?step(x-1,2)+1:step(x,2);
      y=vertical&&!corner?step(y-1,2)+1:step(y,2);
    }else{x=step(x,.5);y=step(y,.5)}
    a.xyz=[x,y,z];
    const hit=parts.findIndex(b=>b.layer===layer&&b.xyz[0]===x&&b.xyz[1]===y&&
      (wall(a)&&wall(b)||b.module===brush&&(brush!=='Slope'||b.yaw===angle)));
    if(hit>=0)replace(hit,a);
    else write([...parts,a],parts.length);
  }
  const plan=parts.map((a,i)=>({a,i})).filter(({a})=>a.layer===layer||
    (a.layer==='Ground'&&['Floor','Window','StoneWindow','Brace','Entry'].includes(a.module)))
    .sort((a,b)=>Number(a.a.layer===layer)-Number(b.a.layer===layer)||Number(b.a.module==='Floor'||b.a.module==='Deck')-Number(a.a.module==='Floor'||a.a.module==='Deck'));
  return <>
    <aside className="ed-plan">
      <h2>Мастерская <button title="Закрыть без сохранения" onClick={close}>×</button></h2>
      <input aria-label="Название дома" maxLength={48} value={h.title} onChange={e=>update({title:e.target.value})}/>
      <div className="ed-tabs">{(Object.keys(levels) as Layer[]).map(l=>
        <button key={l} aria-pressed={l===layer} onClick={()=>changeLayer(l)}>{levels[l]}</button>)}</div>
      <svg viewBox={[-size,-size,size*2,size*2].join(' ')} className="ed-drawing" role="application" aria-label="План здания" onClick={paint}>
        <defs><pattern id="ed-grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" stroke="#674522" strokeOpacity=".38" fill="none" strokeWidth=".04"/></pattern></defs>
        <rect x={-size} y={-size} width={size*2} height={size*2} fill="url(#ed-grid)"/>
        <path d={`M-${size} 0H${size} M0 -${size}V${size}`} stroke="#816343" strokeWidth=".04"/>
        {plan.map(({a,i})=>{
          const [x,y]=a.xyz,tile=['Floor','Deck'].includes(a.module),slope=a.module==='Slope';
          const w=tile||slope||wall(a)||a.module==='Copings'?2:['Gable','Verge'].includes(a.module)?6:.52;
          const d=slope?3:tile?2:wall(a)?.28:.52;
          return <g key={i} transform={`translate(${x} ${-y}) rotate(${-a.yaw})`} opacity={a.layer===layer?1:.22}
            onClick={e=>{if(!brush&&a.layer===layer){e.stopPropagation();select(i)}}}>
            <title>{moduleLabels[a.module]}</title>
            <rect x={-w/2} y={slope?0:-d/2} width={w} height={d} rx=".05" fill={i===focus?'#eea12f':tile?'#c19862':slope?'#936451':activeColor[a.layer]}
              stroke={i===focus?'#943712':'#453521'} strokeWidth=".06"/>
            {wall(a)&&!a.module.includes('Brace')&&<path d="M-.57 0H.57" stroke={a.module.includes('Entry')?'#fff5cf':'#70d0eb'} strokeWidth=".19"/>}
          </g>;
        })}
      </svg>
      <div className="ed-tools">
        <button title="Выбирать детали" aria-pressed={!brush} onClick={()=>select(-1)}>Выбор</button>
        <button onClick={rotate}>↻ {brush?angle:current?.yaw??0}°</button>
        <button aria-pressed={fine} onClick={()=>precision(!fine)}>{fine?'10 см':'Привязка'}</button>
        <button title="Отменить деталь" disabled={!past.length} onClick={()=>{update(past.at(-1)!);ahead([h,...future]);back(past.slice(0,-1));select(-1)}}>↶</button>
        <button title="Вернуть деталь" disabled={!future.length} onClick={()=>{update(future[0]!);back([...past,h]);ahead(future.slice(1));select(-1)}}>↷</button>
      </div>
      <small>{brush?moduleLabels[brush]+' · нажмите на план, чтобы поставить':current?'Нажмите свободную точку плана для переноса':'Выберите деталь на плане или в списке'} · клетка 1 м</small>
      {(layer==='Upper'||layer==='Ground')&&<button disabled={!parts.some(a=>a.layer===layer&&a.module===(layer==='Ground'?'Floor':'Deck'))}
        onClick={()=>{pick(null);write(surround(parts,layer))}}>Обвести пол стенами</button>}
      {layer==='Roof'&&<button onClick={()=>{const r=roof(parts);if(r)write(r,-1,'full');else warn('Нужен сплошной прямоугольник шириной 3 плитки (6 м). Для других форм расставьте скаты вручную.')}}>Собрать двускатную крышу</button>}
      {warning&&<small role="alert">{warning}</small>}
      <select aria-label="Деталь на плане" value={current?focus:-1} onChange={e=>select(+e.target.value)}>
        <option value={-1}>Детали · {parts.length} / 160</option>
        {parts.map((a,i)=>a.layer===layer&&<option key={i} value={i}>{i+1} · {moduleLabels[a.module]} ({a.xyz.slice(0,2).join(', ')})</option>)}
      </select>
      {current&&!brush&&<>
        <div className="ed-tools">
          {(['X','Y','Z'] as const).map((axis,i)=><label key={axis}>{axis} м
            <input type="number" step=".1" value={current.xyz[i]} onChange={e=>{
              const xyz=current.xyz.slice() as HousePart['xyz'];xyz[i]=e.target.valueAsNumber;patch({xyz});
            }}/>
          </label>)}
          <button title="Удалить деталь" onClick={removePart}>×</button>
        </div>
        {attached(current)>=0&&<button onClick={()=>{
          const i=attached(current),d=parts[i]!;
          write(parts.map((a,j)=>j===i?{...a,yaw:d.yaw===current.yaw?(current.yaw+90)%360:current.yaw}:a),focus);
        }}>{parts[attached(current)]?.yaw===current.yaw?'Открыть дверь':'Закрыть дверь'}</button>}
        {current.module.includes('Entry')&&attached(current)<0&&<button onClick={()=>{const door=leaf(current);
          if(parts.some(a=>a.module==='DoorLeaf'&&a.xyz.every((v,i)=>Math.abs(v-door.xyz[i]!)<.01)))return warn('Створка уже установлена.');
          write([...parts,door],parts.length)}}>Навесить створку</button>}
      </>}
    </aside>
    <aside className="ws-right ed-parts">
      <h3>{headings[layer]}</h3>
      <div className="ed-palette">{sets[layer].map(k=><button key={k} data-module={k} aria-pressed={brush===k}
        onClick={()=>{pick(k);mark(-1);warn('')}}><img alt="" src={preview(k)}/>{moduleLabels[k]}</button>)}</div>
      <div className="ed-tools">{(['full','open','ground'] as const).map((v,i)=>
        <button key={v} aria-pressed={h.view===v} onClick={()=>update({view:v})}>{['Весь дом','Без крыши','I этаж'][i]}</button>)}</div>
      <div className="ed-tools">
        <button onClick={()=>set({...p,angle:(p.angle+90)%360})}>↻ Дом {p.angle}°</button>
        <button disabled={p.scale<=.4} onClick={()=>set({...p,scale:+(p.scale-.1).toFixed(2)})}>−</button>
        {Math.round(p.scale*100)}%
        <button disabled={p.scale>=2} onClick={()=>set({...p,scale:Math.min(2,+(p.scale+.1).toFixed(2))})}>＋</button>
      </div>
      <small>Нажмите на карту для переноса дома. Выбранный вид сохранится для всей группы.</small>
      <button className="ws-gold" disabled={busy||!h.title.trim()||!parts.length} onClick={save}>{persisted?'Сохранить дом':'Поставить дом'}</button>
      {persisted&&<div className="ed-tools"><button onClick={copy}>Копировать дом</button><button onClick={remove}>Удалить дом</button></div>}
    </aside>
  </>;
}
