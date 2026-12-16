import { WalkTrace, walkCell } from './WalkTrace';
import {CombatTag} from './CombatTag';
import { useEnvironment } from './Environment';
import { useMemo,useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import {areaContains} from '@nri/contracts';
import { innDoor, inInn, type SpatialScene } from '@nri/contracts/spatial';
import type { PublicToken } from '@nri/contracts';
import type { TableCanvasProps } from '../TableCanvas';
import { TokenHud, type TokenPick } from '../../features/tabletop/TokenHud';
import type { Quality } from './SpatialSwitch';
import { startBoard } from './renderer';

export type Props = {
  create?: typeof startBoard;
  editingWorld?: boolean;
  enterStudio?: boolean;
  photo?: boolean;
  placeWorld?: ((p: { x: number; y: number }, add: boolean) => void) | undefined;
  wheelMenu?: (() => void) | undefined;
  overlay?: React.ReactNode;
  board: TableCanvasProps;
  scene: SpatialScene;
  quality: Quality;
  setQuality?: (quality:Quality)=>void;
  fallback: () => void;
  ru: boolean;
};
export default function SpatialBoard({
  board:source,
  scene,
  quality,
  photo,
  fallback,
  ru,
  editingWorld,
  placeWorld,
  wheelMenu,
  overlay,
  create = startBoard,
}: Props) {
  const [floorView,setFloorView]=useState<boolean>();
  const guests=scene.environment?.upstairs??[];
  const party=source.tokens.filter(t=>t.sceneId===source.sceneId&&t.ownerUserId===source.viewAsUserId);
  const own=party.find(t=>t.id===source.selectedTokenIds[0])??party[0];
  const upper=Boolean(source.village&&!editingWorld&&!placeWorld&&
    (floorView??(own?guests.includes(own.id):source.canManage&&guests.includes(source.selectedTokenIds[0]??''))));
  useLayoutEffect(()=>setFloorView(undefined),[source.sceneId,source.selectedTokenIds[0],scene.environment?.upstairs?.join('/')]);
  const board=useMemo(()=>({...source,innUpper:upper,tokens:source.tokens.filter(t=>
    t.sceneId!==source.sceneId||Boolean(scene.environment?.upstairs?.includes(t.id))===upper)}),[source,scene,upper]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<ReturnType<typeof startBoard> | null>(null);
  const anchors = useRef(new Map<string, HTMLButtonElement>());
  const world=useEnvironment(board,board.village&&!editingWorld&&!placeWorld?scene.environment:undefined,anchors.current,scene.segments.length>0,upper);
  const template=board.village&&!editingWorld&&!placeWorld&&board.combatAim&&'shape' in board.combatAim?board.combatAim:null;
  const origin=board.tokens.find(t=>t.id===template?.source);
  const [cursor,setCursor]=useState<{x:number;y:number;locked:boolean}>();
  useLayoutEffect(()=>setCursor(undefined),[template]);
  function area(){
    if(!origin||!template)return;
    const size=template.feet/(scene.combat?.find(u=>u.id===origin.id)?.feetPerCell??5);
    const width=template.shape==='AREA_CIRCLE'?size*2:size;
    const p=cursor??{x:origin.x+size/2,y:origin.y};
    const angle=template.origin?Math.atan2(p.y-origin.y,p.x-origin.x):0;
    const x=template.origin?origin.x+width/2*Math.cos(angle):p.x;
    const y=template.origin?origin.y+width/2*Math.sin(angle):p.y;
    return {kind:template.shape,width,height:width,x:x-width/2,y:y-width/2,rotation:angle*180/Math.PI};
  }
  const spellArea=area();
  const [pick, setPick] = useState<TokenPick | null>(null);
  const [instant, setInstant] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(false);
  const selected = board.tokens.find(
    (t) => t.id === board.selectedTokenIds[0] && t.sceneId === board.sceneId,
  );
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    distance: number; orbit:boolean;
    token?: PublicToken | undefined;
  } | null>(null);
  const access = (t: PublicToken) => board.connected && board.canEdit(t) && !t.locked;
  const interactive=Boolean(board.connected&&!photo&&!editingWorld&&!placeWorld&&!board.onPlaceAt);
  const walking=Boolean(board.walkId && selected?.id===board.walkId && selected && access(selected));
  const setWalkId=board.setWalkId;
  const walkSession=useRef(0);
  useLayoutEffect(()=>{
    if(!interactive||!setWalkId)return;
    setWalkId('');
    return ()=>setWalkId(null);
  },[interactive,setWalkId,board.sceneId]);
  useLayoutEffect(()=>{
    walkSession.current++;
    if(!board.walkId)return;
    setPick(null);
    setFailure(false);
    if(!walking){
      setWalkId?.('');
      return;
    }
    const cancel=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){
        setWalkId?.('');
        board.onSelectTokens([]);
      }
    };
    window.addEventListener('keydown',cancel);
    return ()=>{
      walkSession.current++;
      setFailure(false);
      window.removeEventListener('keydown',cancel);
    };
  },[board.walkId,walking,board.onSelectTokens,setWalkId]);
  const entrance=!upper&&board.village&&!photo&&!editingWorld&&!placeWorld&&!board.aimAt&&!board.onPlaceAt&&
    scene.segments.some(s=>innDoor(s)&&s.open);
  const walker=entrance&&(selected??board.tokens.find(t=>t.sceneId===board.sceneId&&t.ownerUserId===board.viewAsUserId&&access(t)&&!t.hidden&&Math.hypot(t.x-21,t.y-30)<=2));
  async function cross(t:PublicToken){
    if(busy||!access(t))return;
    setBusy(true);setPick(null);setFailure(false);
    try{
      const ok=await board.onMove(t,21,inInn(t)?31:29);
      if(ok!==true)setFailure(true);
    }catch{setFailure(true)}finally{setBusy(false)}
  }
  useLayoutEffect(() => {
    try {
      const app = create(
        canvas.current!,
        board,
        scene,
        quality,
        (positions) => {
          for (const [id, p] of positions) {
            const el = anchors.current.get(id);
            if (!el) continue;
            const left = p.x.toFixed(1) + 'px',
              top = p.y.toFixed(1) + 'px';
            if (el.style.left !== left) el.style.left = left;
            if (el.style.top !== top) el.style.top = top;
            el.style.visibility = 'visible';
          }
        },
        fallback,
      );
      engine.current = app;
      return () => {
        engine.current = null;
        app.dispose();
      };
    } catch {
      fallback();
    }
  }, [
    create,
    quality,
    board.sceneWidth,
    board.sceneHeight,
    board.gridSize,
    board.gridEnabled,
    board.unitsPerCell,
    fallback,
  ]);
  useLayoutEffect(() => {
    const state={...board,spellArea,environmentPreview:world.preview};
    engine.current?.update(state, scene, instant);
    if (pick && !board.tokens.some((t) => pick.ids.includes(t.id))) setPick(null);
  }, [board, scene, instant, quality,world.preview,cursor]);
  function select(t: PublicToken, hud = false) {
    if(board.aimAt){board.aimAt(t.id);return;}
    board.onSelectObjects?.([]);
    board.onSelectTokens([t.id]);
    setFailure(false);
    setPick(hud ? { ids: [t.id], x: 10, y: 74, scope: board.interactionScope } : null);
  }
  function inspect(x:number,y:number){
    if(!canvas.current||!engine.current||!world.inspect||board.aimAt||board.onPlaceAt)return false;
    const rect=canvas.current.getBoundingClientRect();
    const projection=engine.current.projection as {pickObject?:(p:{x:number;y:number})=>string|undefined};
    const id=projection.pickObject?.({x:x-rect.left,y:y-rect.top});
    if(!id)return false;
    world.inspect(id);return true;
  }
  function down(e: PointerEvent<HTMLElement>, token?: PublicToken) {
    if ((e.button !== 0 && (e.button!==1 || token)) || busy) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, distance: 0, orbit:!token&&(e.button===1||e.altKey), token };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent<HTMLElement>) {
    const d = drag.current;
    if(walking&&failure&&e.currentTarget===canvas.current)setFailure(false);
    if(!d&&template&&!cursor?.locked&&engine.current&&canvas.current){
      const b=canvas.current.getBoundingClientRect();
      const p=engine.current.projection.world({x:e.clientX-b.left,y:e.clientY-b.top});
      setCursor({x:p.x/board.gridSize,y:p.y/board.gridSize,locked:false});
    }
    if (!d || d.id !== e.pointerId) return;
    const x = e.clientX - d.x,
      y = e.clientY - d.y;
    d.distance += Math.hypot(x, y);
    if(d.orbit)engine.current?.orbit(-x*.009);
    else if (!d.token && d.distance > 4) engine.current?.pan(x, y);
    d.x = e.clientX;
    d.y = e.clientY;
  }
  async function up(e: PointerEvent<HTMLElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || busy || !engine.current || !canvas.current) return;
    drag.current = null;
    if (photo || d.orbit || (!d.token && d.distance > 4)) return;
    if(template){
      const rect=canvas.current.getBoundingClientRect();
      const p=engine.current.projection.world({x:e.clientX-rect.left,y:e.clientY-rect.top});
      setCursor({x:d.token?.x??p.x/board.gridSize,y:d.token?.y??p.y/board.gridSize,locked:!cursor?.locked});
      return;
    }
    if (walking && d.token) return;
    if (d.token && d.distance <= 4) {
      if(world.pick({x:d.token.x*32,y:d.token.y*32}))return;
      select(d.token, d.token.id === selected?.id);
      return;
    }
    const bounds = canvas.current.getBoundingClientRect();
    const p = engine.current.projection.world({ x: e.clientX - bounds.left, y: e.clientY - bounds.top });
    if (p.x < 0 || p.y < 0 || p.x > board.sceneWidth || p.y > board.sceneHeight) return;
    if(board.aimAt||world.pick(p))return;
    if(!d.token&&!selected&&inspect(e.clientX,e.clientY))return;
    if (!d.token && placeWorld) {
      placeWorld(p, e.shiftKey);
      return;
    }
    if (board.onPlaceAt) {
      board.onPlaceAt(p);
      return;
    }
    const t = d.token ?? selected;
    if (
      !t ||
      !access(t) ||
      !board.tokens.some((current) => current.id === t.id && current.version === t.version)
    )
      return;
    setPick(null);
    setBusy(true);
    setFailure(false);
    const cell = (n: number) => walkCell(n,board);
    try {
      const x = cell(p.x),
        y = cell(p.y);
      if (x === t.x && y === t.y) return;
      // A late acknowledgement must not clear a new turn or a different selection.
      const session=walkSession.current;
      const moved=await board.onMove(t,x,y);
      if(session!==walkSession.current)return;
      if (moved !== true) setFailure(true);
      else if (walking) {
        setWalkId?.('');
        board.onSelectTokens([]);
      }
    } catch {
      setFailure(true);
    } finally {
      setBusy(false);
    }
  }
  const events = {
    onPointerMove: move,
    onPointerUp: up,
    onPointerCancel: () => {
      drag.current = null;
    },
  };
  return (
    <div
      className={
        'table-canvas spatial-surface' +
        (overlay ? ' studio-full' : '') +
        (editingWorld ? ' studio-build' : '')
      }
    >
      {overlay}
      {world.panel}
      {source.village&&!editingWorld&&!placeWorld&&!photo&&scene.segments.some(innDoor)&&
        (source.canManage||party.some(t=>guests.includes(t.id))&&party.some(t=>!guests.includes(t.id)))&&
        <div className="inn-levels" aria-label="Этаж трактира">
          <button aria-pressed={!upper} onClick={()=>setFloorView(false)}>I · Зал</button>
          <button aria-pressed={upper} onClick={()=>setFloorView(true)}>II · Комнаты ({guests.length})</button>
        </div>}
      {walker&&access(walker)&&Math.hypot(walker.x-21,walker.y-30)<=2&&
        <button className="inn-cross" disabled={busy} onClick={()=>void cross(walker)}>
          {inInn(walker)?'Выйти на улицу':'Войти в трактир'} · {walker.name}
        </button>}
      <canvas
        key={quality}
        data-testid="spatial-board"
        data-walking={walking?selected?.id:undefined}
        ref={canvas}
        aria-label={ru ? 'Открытая сцена 3D' : 'Open 3D scene'}
        onPointerDown={(e) => {if(e.button===1)e.preventDefault();down(e)}}
        onContextMenu={(e) => {
          if(photo){e.preventDefault();return}
          if(inspect(e.clientX,e.clientY)){e.preventDefault();return}
          if (wheelMenu) {
            e.preventDefault();
            wheelMenu();
          }
        }}
        {...events}
        onWheel={(e) => engine.current?.camera(e.deltaY < 0 ? 'in' : 'out')}
      />
      {board.village&&<div className="ford-preparing" role="status">
        {ru?'Готовим свет и материалы…':'Preparing lights and materials…'}
      </div>}
      {board.tokens
        .filter((t) => t.sceneId === board.sceneId && t.opacity > 0)
        .map((t) => {
          const bar = t.resources[0]?.maximum ? t.resources[0] : null;
          return (
            <button
              key={t.id}
              type="button"
              ref={(el) => {
                if (el) anchors.current.set(t.id, el);
                else anchors.current.delete(t.id);
              }}
              className="spatial-anchor"
              title={t.showName ? t.name : undefined}
              aria-pressed={selected?.id === t.id}
              data-spatial-token={t.id}
              data-x={t.x}
              data-y={t.y}
              data-look={t.marker}
              data-hp={bar?.current}
              data-in-area={spellArea&&!(template?.origin&&t.id===origin?.id)&&areaContains(spellArea,t)}
              data-party={Boolean(t.ownerUserId)}
              data-movable={access(t)}
              onPointerDown={(e) => down(e, t)}
              {...events}
              onContextMenu={(e) => {
                e.preventDefault();
                select(t, true);
              }}
              onClick={(e) => {
                if (e.detail === 0) select(t, true);
              }}
            >
              {board.village&&!editingWorld&&scene.combat&&<CombatTag token={t} units={scene.combat}
                aim={board.combatAim&&'bonus' in board.combatAim?board.combatAim:null} cue={board.combatCue} tokens={board.tokens} ru={ru}/>}
              <span>
                <b>{t.showName ? t.name : '◆'}</b>
                {bar && (
                  <strong>
                    {bar.current}/{bar.maximum}
                  </strong>
                )}
              </span>
            </button>
          );
        })}
      <div className="spatial-tools">
        <button onClick={() => engine.current?.camera('in')} aria-label={ru ? 'Приблизить' : 'Zoom in'}>
          +
        </button>
        <button onClick={() => engine.current?.camera('out')} aria-label={ru ? 'Отдалить' : 'Zoom out'}>
          −
        </button>
        <button title={ru?'Свободное вращение · Alt + перетаскивание или средняя кнопка':'Orbit · Alt + drag or middle button'} onClick={() => engine.current?.camera('rotate')} aria-label={ru ? 'Повернуть' : 'Rotate'}>
          ↻
        </button>
        <button onClick={() => engine.current?.camera('fit')}>{board.fitLabel}</button>
        <button aria-pressed={instant} onClick={() => setInstant(!instant)}>
          {ru ? 'Мгновенно' : 'Instant'}
        </button>
      </div>
      {walking&&board.village&&scene.segments.length>0&&selected&&!busy&&engine.current&&canvas.current&&
        <WalkTrace canvas={canvas.current} projection={engine.current.projection} token={selected} board={board}
          scale={scene.combat?.find(unit=>unit.id===selected.id)?.feetPerCell} ru={ru}/>}
      {walking && <div className="walk-guide" role="status">
        <span>{busy ? (ru?'Ожидаем сервер…':'Awaiting server…')
          : failure ? (board.walkError || (ru?'Путь недоступен. Выберите другую точку.':'Path unavailable. Choose another destination.'))
          : selected?.name+(ru?' · Щёлкните по земле':' · Click the ground')}</span>
        <button type="button" disabled={busy} onClick={()=>{setWalkId?.('');board.onSelectTokens([]);setFailure(false)}}>
          {ru?'Отмена':'Cancel'} · Esc
        </button>
      </div>}
      {!walking && !pick && (!overlay || failure) && (
        <div className="spatial-hint" role="status">
          {failure
            ? ru
              ? 'Перемещение не подтверждено'
              : 'Move not confirmed'
            : busy
              ? ru
                ? 'Ожидаем сервер…'
                : 'Awaiting server…'
              : selected
                ? access(selected)
                  ? ru
                    ? 'Выберите точку на земле'
                    : 'Choose a destination'
                  : ru
                    ? 'Только просмотр'
                    : 'Read only'
                : ru
                  ? 'Открытая сцена · выберите фигуру'
                  : 'Public demo · select a figure'}
          {selected && (
            <>
              {board.village &&
                board.canManage &&
                board.changeLook &&
                (!selected.marker || selected.marker.startsWith('ford:')) && (
                  <select
                    aria-label={ru ? 'Облик' : 'Appearance'}
                    data-testid="ford-look"
                    value={selected.marker ?? ''}
                    onChange={(e) => board.changeLook?.(selected, e.target.value)}
                  >
                    <option value="">{ru ? 'По умолчанию' : 'Default'}</option>
                    {Object.entries({
                      mira: 'Мира',
                      yan: 'Ян',
                      ruta: 'Рута',
                      thorn: 'Терновый вожак',
                      witch: 'Ведьма переправы',
                      bell: 'Звонарь',
                      ash: 'Угольный гончий',
                      reed: 'Дозорный трясины',
                      dew: 'Хранительница росы',
                    }).map(([id, name]) => (
                      <option key={id} value={'ford:' + id}>
                        {name}
                      </option>
                    ))}
                  </select>
                )}
              {board.canManage && board.village && selected.gmNote && (
                <details className="ford-notes" key={selected.id}>
                  <summary>{ru ? 'Карточка NPC' : 'NPC notes'}</summary>
                  <div>{selected.gmNote}</div>
                </details>
              )}
              <button onClick={() => select(selected, true)}>{ru ? 'Действия' : 'Actions'}</button>
              <button
                onClick={() => {
                  board.onSelectTokens([]);
                  setFailure(false);
                }}
              >
                ×
              </button>
            </>
          )}
        </div>
      )}
      {pick && engine.current && (
        <TokenHud
          key={pick.ids[0]}
          pick={pick}
          tokens={board.tokens}
          grid={board.gridSize}
          snap={board.snapToGrid}
          units={board.unitsPerCell}
          label={board.unitLabel}
          projection={engine.current.projection}
          editable={board.canEdit}
          manage={board.canManage}
          move={board.onMove}
          close={() => setPick(null)}
          controls={(token, target) => board.tokenControls?.(token, target)}
        />
      )}
    </div>
  );
}
