import { RoomPartitionControls } from './RoomPartitionControls';
import { partitionedRoom } from './roomPartition';
import { BarrierCommands } from './BarrierCommands';
import { canEditRoomVertex, moveRoomVertex } from './roomVertices';
import { useState } from 'react';
import { isPaintedTravelProp, mapBarrierFinishAsset, mapDocumentSchema, mapFinishesFor, materialIds, propIds, type MapBarrier, type MapDocument, type MapElement, type MapFinish, type MapLayer, type MapMaterial, type MapProp } from '@nri/contracts/map-studio';
import { mapPropArt, mapPropThumbnail, materialArt } from '@nri/contracts/map-art';
import { hasAttachedOpening, linkRoomPerimeter, moveAttachedOpening, resizeAttachedOpening, roomSelection } from './openingEditing';
import { framePoint, selectionFrame, transformSelection } from './selectionTransform';
import { itemPosition, moveElements, placeProp } from './editorModel';

type ElementOf<K extends MapElement['kind']> = Extract<MapElement, { kind: K }>;
type Light = MapDocument['lighting']['lights'][number];
type Props = {
  doc: MapDocument; selected: ReadonlySet<string>; select: (ids: Set<string>) => void;
  commit: (doc: MapDocument) => void; duplicate: () => void; remove: () => void;
  aspectLocked: boolean; setAspectLocked: (v: boolean) => void;
  tr: (en: string, ru: string) => string; name: (v: MapProp | MapMaterial) => string; layerName: (id: MapLayer['id']) => string;
};
const kindNames = {
  STROKE: ['Brush stroke', 'Мазок'], PATH: ['Path', 'Линия'], AREA: ['Surface', 'Поверхность'],
  WALL: ['Wall', 'Стена'], DOOR: ['Door', 'Дверь'], WINDOW: ['Window', 'Окно'],
} as const;
const finishNames: Record<MapFinish, [string, string]> = {
  painted: ['Painted stone', 'Расписной камень'], autumn: ['Autumn', 'Осень'], frost: ['Frost', 'Иней'], timber: ['Timber', 'Древесина'], masonry: ['Masonry', 'Каменная кладка'],
  thatch: ['Thatch', 'Солома'], terracotta: ['Terracotta', 'Черепица'], iron: ['Iron', 'Железо'],
};
function common<T>(values: readonly T[]): T | undefined {
  return values.length && values.every(value => value === values[0]) ? values[0] : undefined;
}

function Numeric({ label, values, min, max, integer, mixed, apply }: {
  label: string; values: number[]; min: number; max: number; integer?: boolean; mixed: string; apply: (v: number) => void;
}) {
  const value = common(values);
  const display = value === undefined ? '' : String(Math.round(value * 1000) / 1000);
  return <label>{label}<input key={display} type="number" step={integer ? 1 : 'any'} min={min} max={max}
    defaultValue={display} placeholder={mixed} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
    onBlur={e => {
      const input = e.currentTarget, next = input.valueAsNumber;
      if (!Number.isFinite(next) || !input.validity.valid) input.value = display;
      else if (input.value !== display) { input.value = display; apply(next); }
    }} /></label>;
}

export function ObjectInspector({ doc, selected, select, commit, duplicate, remove, tr, name, layerName, aspectLocked, setAspectLocked }: Props) {
  const [pointIndex, setPointIndex] = useState(0);
  const [message, setMessage] = useState('');
  const locked = new Set(doc.layers.filter(l => l.locked).map(l => l.id));
  const items = doc.elements.filter(e => selected.has(e.id) && !locked.has(e.layer));
  const lights = doc.lighting.lights.filter(e => selected.has(e.id) && !locked.has('LIGHTING'));
  const all = items.length > 0 && !lights.length;
  const count = items.length + lights.length;
  const props = items.filter(e => e.kind === 'PROP');
  const walls = items.filter(e => e.kind === 'BARRIER');
  const painted = items.filter(e => 'points' in e);
  const lines = painted.filter(e => e.kind === 'STROKE' || e.kind === 'PATH');
  const strokes = lines.filter(e => e.kind === 'STROKE'), paths = lines.filter(e => e.kind === 'PATH');
  const one = all && items.length === 1 ? items[0] : undefined;
  const mixed = tr('Mixed values', 'Разные значения');
  const displayName = (e: MapElement) => {
    if (e.title) return e.title;
    if (e.kind === 'PROP') {
      const resource = doc.resources?.find(r => r.id === e.resourceId);
      return resource ? tr(resource.name, resource.nameRu ?? resource.name) : name(e.asset);
    }
    if (e.kind === 'AREA' && e.roomId === e.id) return tr('Room', 'Комната');
    const [en, ru] = kindNames[e.kind === 'BARRIER' ? e.obstacle.kind : e.kind];
    return tr(en, ru);
  };
  function save(next: MapDocument) {
    if (next === doc) return false;
    if (!mapDocumentSchema.safeParse(next).success) {
      setMessage(tr('This edit exceeds map limits or conflicts with another barrier.', 'Изменение нарушает границы карты или накладывает препятствия друг на друга.'));
      return false;
    }
    setMessage(''); commit(next); return true;
  }
  function edit<T extends MapElement>(targets: T[], change: (item: T) => MapElement) {
    const changed = new Map(targets.map(e => [e.id, change(e)]));
    save({ ...doc, elements: doc.elements.map(e => changed.get(e.id) ?? e) });
  }
  const editLights = (change: (l: Light) => Light) => save({ ...doc, lighting: { ...doc.lighting,
    lights: doc.lighting.lights.map(l => lights.includes(l) ? change(l) : l) } });
  const num = (label: string, values: number[], min: number, max: number, apply: (v: number) => void, integer = false) =>
    <Numeric key={label} {...{ label, values, min, max, apply, mixed, integer }} />;
  const tick = (label: string, values: boolean[], apply: (value: boolean) => void) =>
    <label key={label} className="map-check"><input type="checkbox" checked={common(values) === true}
      ref={node => { if (node) node.indeterminate = common(values) === undefined; }}
      onChange={event => apply(event.target.checked)} />{label}</label>;
  const choose = (label: string, value: string | undefined, options: readonly (readonly [string, string])[], apply: (v: string) => void) =>
    <label>{label}<select aria-label={label} value={value ?? '__mixed'} onChange={event => apply(event.target.value)}>
      {value === undefined && <option value="__mixed" disabled>{mixed}</option>}
      {options.map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select></label>;

  const styles = items.filter(e => e.kind === 'PROP' || e.kind === 'BARRIER');
  const finishesFor = (e: ElementOf<'PROP'> | MapBarrier) => mapFinishesFor(e.kind === 'PROP' ? e.asset : mapBarrierFinishAsset(e.obstacle.kind));
  const finishes = styles[0] ? finishesFor(styles[0]).filter(f => styles.every(e => finishesFor(e).includes(f))) : [];
  const pointList = one && 'points' in one ? one.points : one?.kind === 'BARRIER' ? [one.obstacle.start, one.obstacle.end] : [];
  const currentPointIndex = Math.min(pointIndex, pointList.length - 1);
  const vertex = pointList[currentPointIndex];
  const attached = one?.kind === 'BARRIER' && hasAttachedOpening(doc, one.id);
  const room = one?.kind === 'AREA' && (one.roomId === one.id || partitionedRoom(doc,one)) ? one : undefined;
  const legacyRoom = one?.kind === 'AREA' && !room ? linkRoomPerimeter(doc, one) : null;
  const roomAcceptsRoof = room?.points.length === 4 && !partitionedRoom(doc,room) && room.points.every((p, i) => {
    const b = room.points[(i + 1) % 4]!;
    return Math.abs(p.x - b.x) < .003 || Math.abs(p.y - b.y) < .003;
  });
  const image = one && doc.resources?.find(r => r.id === one.resourceId);
  const categories = new Set(props.map(e => mapPropArt[e.asset].category));
  const resourceKind = all && props.length === count ? 'PROP' : all && painted.length === count ? 'MATERIAL' : undefined;
  const resources = (doc.resources ?? []).filter(r => r.kind === resourceKind);
  return <>
    {count > 0 && <details open className="map-object-properties">
      <summary>{count === 1 ? one ? displayName(one) : tr('Light', 'Свет') : tr('Selection', 'Выделение') + ' · ' + count}</summary>
      {one?.kind === 'PROP' && <img className="map-object-preview" alt={displayName(one)} src={one.resourceId
        ? (doc.projection === 'DIMETRIC' ? image?.dimetric ?? image?.top : image?.top)
        : 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(mapPropThumbnail(one.asset, doc.projection,
          { ...(one.finish && { finish: one.finish }), flipX: !!one.flipX, flipY: !!one.flipY }))} />}
      {one?.kind === 'PROP' && doc.projection === 'DIMETRIC' && (image || one.finish === 'painted' || isPaintedTravelProp(one.asset)) &&
        <small>{tr('The illustration has a fixed viewing angle. Rotation changes the footprint.', 'У рисунка фиксированный ракурс. Поворот меняет ориентацию основания.')}</small>}
      {all && tick(tr('Lock instance','Заблокировать экземпляр'),items.map(e=>!!e.locked),v=>edit(items,e=>({...e,locked:v})))}
      {items.some(e=>e.locked) && <small>{tr('Unlock selected instances to edit them.','Разблокируйте выбранные экземпляры для редактирования.')}</small>}
      <fieldset className="map-edit-fields" disabled={items.some(e=>e.locked)}>
      {one && <label>{one.kind === 'AREA' && one.roomId === one.id ? tr('Room name', 'Название комнаты') : tr('Object name', 'Название объекта')}
        <input key={one.id + (one.title ?? '')} maxLength={64} defaultValue={one.title ?? ''} placeholder={displayName(one)} onBlur={event => {
          const title = event.target.value.trim() || undefined;
          if (title !== one.title) edit([one], item => ({ ...item, title }));
        }} />
      </label>}
      {all && tick(tr('Hide on map','Скрыть на карте'),items.map(e=>!!e.hidden),v=>edit(items,e=>({...e,hidden:v})))}
      {all && tick(tr('GM only instance','Экземпляр только для ведущего'),items.map(e=>!!e.gmOnly),v=>edit(items,e=>({...e,gmOnly:v})))}
      {one && <details><summary>{tr('Custom properties','Дополнительные свойства')}</summary>
        <small className="map-instance-id">ID · {one.id}</small>
        <label>{tr('One key=value per line','Одна пара ключ=значение на строку')}<textarea key={one.id+JSON.stringify(one.properties)}
          defaultValue={one.properties?.map(r=>r.key+'='+r.value).join('\n') ?? ''} maxLength={3860}
          onBlur={event=>{
            const lines=event.target.value.split('\n').filter(line=>line.trim());
            if (lines.some(line=>line.indexOf('=')<1)) {setMessage(tr('Enter properties as key=value.','Введите свойства в формате ключ=значение.'));return;}
            const properties=lines.map(line=>({key:line.slice(0,line.indexOf('=')).trim(),value:line.slice(line.indexOf('=')+1)}));
            if (JSON.stringify(properties)!==JSON.stringify(one.properties??[])) edit([one],e=>({...e,properties}));
          }}/></label></details>}
      <div className="map-actions"><button onClick={duplicate}>{tr('Duplicate', 'Дублировать')}</button><button onClick={remove}>{tr('Delete', 'Удалить')}</button></div>
      {all && choose(tr('Layer', 'Слой'), common(items.map(e => e.layer)), doc.layers.filter(l => !l.locked).map(l => [l.id, layerName(l.id)]),
        v => edit(items, e => ({ ...e, layer: v as MapLayer['id'] })))}
      {one && <div className="map-coordinate-pair">{(['x', 'y'] as const).map(axis => {
        const pos = itemPosition(one);
        return num(axis.toUpperCase(), [pos[axis]], 0, axis === 'x' ? doc.width : doc.height, v => {
          const dx = axis === 'x' ? v - pos.x : 0, dy = axis === 'y' ? v - pos.y : 0;
          save(moveAttachedOpening(doc, one.id, dx, dy) ?? moveElements(doc, roomSelection(doc, new Set([one.id])), dx, dy));
        });
      })}</div>}
      {all && props.length === count && <>
        {categories.size === 1 && choose(tr('Replace object', 'Заменить объект'), common(props.map(e => e.asset)),
          propIds.filter(asset => categories.has(mapPropArt[asset].category)).map(v => [v, name(v)]), v => edit(props, e => {
            const asset = v as MapProp;
            return { ...e, asset, resourceId: undefined, finish: e.finish && mapFinishesFor(asset).includes(e.finish) ? e.finish : undefined };
          }))}
        {tick(tr('Keep proportions', 'Сохранять пропорции'), [aspectLocked], setAspectLocked)}
        <div className="map-coordinate-pair">
          {(['width', 'depth'] as const).map(k => num(k === 'width' ? tr('Width', 'Ширина') : tr('Depth', 'Глубина'), props.map(e => e[k]), 1, 4096,
            v => edit(props, e => { const other = k === 'width' ? 'depth' : 'width'; return { ...e, [k]: v, [other]: aspectLocked ? e[other] * v / e[k] : e[other] }; })))}
          {num(tr('Rotation', 'Поворот'), props.map(e => e.rotation), -360, 360, v => edit(props, e => ({ ...e, rotation: v })))}
          {num(tr('Height', 'Высота'), props.map(e => e.elevation), 0, 512, v => edit(props, e => ({ ...e, elevation: v })))}
          {num(tr('Depth order', 'Порядок'), props.map(e => e.order), -4096, 4096, v => edit(props, e => ({ ...e, order: v })), true)}
          {num(tr('Object opacity', 'Непрозрачность объекта'), props.map(e => e.opacity ?? 1), 0, 1, v => edit(props, e => ({ ...e, opacity: v })))}
        </div>
        {tick(tr('Mirror horizontally', 'Отразить по горизонтали'), props.map(e => !!e.flipX), v => edit(props, e => ({ ...e, flipX: v })))}
        {doc.projection === 'TOP_DOWN' && tick(tr('Mirror vertically', 'Отразить по вертикали'), props.map(e => !!e.flipY), v => edit(props, e => ({ ...e, flipY: v })))}
      </>}
      {all && styles.length === count && finishes.length > 0 && choose(tr('Finish', 'Отделка'), common(styles.map(e => e.finish ?? '')),
        [['', tr('Original', 'Исходная')], ...finishes.map(v => [v, tr(...finishNames[v])] as const)],
        v => edit(styles, e => ({ ...e, finish: v ? v as MapFinish : undefined })))}
      {all && painted.length === count && <>
        {num(tr('Texture scale', 'Масштаб текстуры'), painted.map(e=>e.textureScale ?? 1), .125, 8, v=>edit(painted,e=>({...e,textureScale:v})))}
        {num(tr('Texture angle', 'Поворот текстуры'), painted.map(e=>e.textureRotation ?? 0), -360, 360, v=>edit(painted,e=>({...e,textureRotation:v})))}
        {choose(tr('Material', 'Материал'), common(painted.map(e => e.material)), materialIds.map(v => [v, name(v)]),
          v => edit(painted, e => ({ ...e, material: v as MapMaterial, resourceId: undefined })))}
        <div className="map-materials map-selection-materials">{materialIds.map(m => <button key={m} title={name(m)} aria-label={tr('Apply ', 'Применить ') + name(m)}
          aria-pressed={painted.every(e => e.material === m && !e.resourceId)} style={{ backgroundColor: materialArt[m][0] }}
          onClick={() => edit(painted, e => ({ ...e, material: m, resourceId: undefined }))} />)}</div>
      </>}
      {resourceKind && resources.length > 0 && choose(tr('Imported artwork', 'Загруженное изображение'),
        common(items.map(e => ('resourceId' in e && e.resourceId) || '')), [['', tr('Built-in artwork', 'Встроенное оформление')], ...resources.map(r => [r.id, tr(r.name, r.nameRu ?? r.name)] as const)],
        v => edit(items, e => ({ ...e, resourceId: v || undefined })))}
      {all && lines.length === count && num(tr('Width', 'Ширина'), lines.map(e => e.width), 1, 4096, v => edit(lines, e => ({ ...e, width: v })))}
      {all && strokes.length === count && <>
        {num(tr('Stroke opacity', 'Непрозрачность мазка'), strokes.map(e => e.opacity), 0, 1, v => edit(strokes, e => ({ ...e, opacity: v })))}
        {tick(tr('Soft edge', 'Мягкий край'), strokes.map(e => e.soft), v => edit(strokes,e => ({ ...e, soft: v })))}
        {tick(tr('Square brush', 'Квадратная кисть'), strokes.map(e => e.square), v => edit(strokes,e => ({ ...e, square: v })))}
      </>}
      {one && (one.kind==='PATH' || one.kind==='STROKE') && currentPointIndex>0 && currentPointIndex<one.points.length-1 &&
        <button onClick={()=>{ const id=crypto.randomUUID();
          const left={...one,points:one.points.slice(0,currentPointIndex+1)}, right={...one,id,points:one.points.slice(currentPointIndex)};
          const next={...doc,elements:doc.elements.flatMap((e):MapElement[]=>e.id===one.id ? [left,right] : [e])};
          if (mapDocumentSchema.safeParse(next).success) { save(next);select(new Set([id]));setPointIndex(0); }
        }}>{tr('Split at control point','Разделить в выбранной точке')}</button>}
      {all && paths.length === count && choose(tr('Path ends','Окончания линии'), common(paths.map(e=>e.cap ?? 'round')),
        [['round',tr('Round','Круглые')],['square',tr('Square','Квадратные')],['butt',tr('Flat','Плоские')]],
        v=>edit(paths,e=>({...e,cap:v as 'round'|'square'|'butt'})))}
      {all && paths.length === count && tick(tr('Smooth path', 'Плавная линия'), paths.map(e => e.smooth), v => edit(paths, e => ({ ...e, smooth: v })))}
      {all && paths.length === count && <>
        {num(tr('End width', 'Ширина в конце'), paths.map(e => e.edge?.widthEnd ?? e.width), 1, 4096,
          v => edit(paths, e => ({ ...e, edge: { feather: e.edge?.feather ?? 16, shoulder: e.edge?.shoulder ?? (e.layer === 'WATER' ? 'sand' : 'dryGrass'), widthEnd: v } })))}
        {num(tr('Edge blend', 'Переход по краям'), paths.map(e => e.edge?.feather ?? 0), 0, 64,
          v => edit(paths, e => ({ ...e, edge: { widthEnd: e.edge?.widthEnd ?? e.width, shoulder: e.edge?.shoulder ?? (e.layer === 'WATER' ? 'sand' : 'dryGrass'), feather: v } })))}
        {choose(tr('Edge material', 'Покрытие края'), common(paths.map(e => e.edge?.shoulder ?? (e.layer === 'WATER' ? 'sand' : 'dryGrass'))),
          materialIds.map(value => [value, name(value)] as const), v => edit(paths, e => ({ ...e,
            edge: { widthEnd: e.edge?.widthEnd ?? e.width, feather: e.edge?.feather ?? 16, shoulder: v as MapMaterial } })))}
      </>}
      {all && walls.length === count && <>
        <BarrierCommands key={walls.map(w => w.id + w.obstacle.kind).join()} doc={doc} walls={walls} save={save} select={select} tr={tr} />
        <div className="map-coordinate-pair">
          {num(tr('Height', 'Высота'), walls.map(e => e.elevation), 1, 512, v => edit(walls, e => ({ ...e, elevation: v })))}
          {num(tr('Thickness', 'Толщина'), walls.map(e => e.thickness), 1, 48, v => edit(walls, e => ({ ...e, thickness: v })))}
        </div>
        {tick(tr('Blocks movement', 'Блокирует движение'), walls.map(e => e.obstacle.blocksMovement), v => edit(walls, e => ({ ...e, obstacle: { ...e.obstacle, blocksMovement: v } })))}
        {tick(tr('Blocks sight', 'Блокирует обзор'), walls.map(e => e.obstacle.blocksVision), v => edit(walls, e => ({ ...e, obstacle: { ...e.obstacle, blocksVision: v } })))}
        {tick(tr('Secret', 'Секретное препятствие'), walls.map(e => e.obstacle.visibility === 'SECRET'), v => edit(walls, e => ({ ...e, obstacle: { ...e.obstacle, visibility: v ? 'SECRET' : 'STANDARD' } })))}
        {walls.every(e => e.obstacle.kind === 'DOOR') && choose(tr('Door state', 'Состояние двери'), common(walls.map(e => e.obstacle.doorState ?? 'CLOSED')),
          [['OPEN', tr('Open', 'Открыта')], ['CLOSED', tr('Closed', 'Закрыта')], ['LOCKED', tr('Locked', 'Заперта')]],
          v => edit(walls, e => ({ ...e, obstacle: { ...e.obstacle, doorState: v as 'OPEN' | 'CLOSED' | 'LOCKED' } })))}
        {one?.kind === 'BARRIER' && attached && num(tr('Opening width', 'Ширина проёма'), [Math.hypot(one.obstacle.end.x - one.obstacle.start.x, one.obstacle.end.y - one.obstacle.start.y)],
          1, 4096, v => save(resizeAttachedOpening(doc, one.id, v) ?? doc))}
      </>}
      {room && <RoomPartitionControls doc={doc} floor={room} save={save} select={select} tr={tr} />}
      {legacyRoom && <button onClick={() => save(legacyRoom)}>{tr('Link perimeter walls to floor', 'Связать стены периметра с полом')}</button>}
      {room && roomAcceptsRoof && !doc.elements.some(e => e.roomId === room.id && e.kind === 'PROP' && e.asset === 'roof') && <button disabled={locked.has('ROOFS')} onClick={() => {
        const frame = selectionFrame([room], [])!;
        const e = placeProp('roof', frame.center, 'ROOFS');
        if (e.kind === 'PROP') save({ ...doc, elements: [...doc.elements, { ...e, roomId: room.id, width: frame.width, depth: frame.depth }] });
      }}>{tr('Add room roof', 'Добавить крышу помещения')}</button>}
      {room && <div className="map-coordinate-pair">{(['width', 'depth'] as const).map(axis => {
        const frame = selectionFrame([room], [])!;
        return num(axis === 'width' ? tr('Room width', 'Ширина комнаты') : tr('Room depth', 'Глубина комнаты'), [frame[axis]], 8, 4096, v => {
          const first = framePoint(frame, axis === 'width' ? 1 : 0, axis === 'depth' ? 1 : 0);
          const last = framePoint(frame, axis === 'width' ? v / frame.width : 0, axis === 'depth' ? v / frame.depth : 0);
          save(transformSelection(doc, roomSelection(doc, new Set([room.id])), frame, axis, first, last, false, false, false));
        });
      })}</div>}
      {one && vertex && !attached && <>
        {choose(tr('Control point', 'Контрольная точка'), String(currentPointIndex), pointList.map((_, i) => [String(i), String(i + 1)]), v => setPointIndex(Number(v)))}
        {room && !canEditRoomVertex(doc, room, currentPointIndex) ? <small>{tr('This corner needs two uninterrupted, unlocked walls and an uncovered floor.', 'Для этого угла нужны две целые незаблокированные стены и пол без крыши.')}</small> :
        <div className="map-coordinate-pair">{(['x','y'] as const).map(axis => num(tr('Point ', 'Точка ') + axis.toUpperCase(), [vertex[axis]], 0,
          axis === 'x' ? doc.width : doc.height, v => {
            if (room) {
              const next = moveRoomVertex(doc, room, currentPointIndex, { ...vertex, [axis]: v });
              if (next === doc) setMessage(tr('The corner would cross or collapse an edge.', 'Стороны контура пересекутся или совпадут.'));
              else save(next);
              return;
            }
            edit([one], e => {
            const point = { ...vertex, [axis]: v };
            if (e.kind === 'BARRIER') return { ...e, obstacle: { ...e.obstacle, [currentPointIndex === 0 ? 'start' : 'end']: point } };
            return 'points' in e ? { ...e, points: e.points.map((p, i) => i === currentPointIndex ? point : p) } : e;
            });
          }))}</div>}
      </>}
      {lights.length === count && <>
        {lights.length === 1 && <div className="map-coordinate-pair">{(['x','y'] as const).map(axis => num(axis.toUpperCase(), lights.map(l => l.position[axis]), 0,
          axis === 'x' ? doc.width : doc.height, v => editLights(l => ({ ...l, position: { ...l.position, [axis]: v } }))))}</div>}
        {num(tr('Light radius', 'Радиус света'), lights.map(l => l.radius), 16, 2048, v => editLights(l => ({ ...l, radius: v })), true)}
        {tick(tr('Light enabled', 'Источник включён'), lights.map(l=>l.enabled !== false), v=>editLights(l=>({...l,enabled:v})))}
        {num(tr('Light intensity', 'Интенсивность света'), lights.map(l => l.intensity), .1, 1, v => editLights(l => ({ ...l, intensity: v })))}
        <label>{tr('Light color', 'Цвет света')} {common(lights.map(l => l.tint)) === undefined && mixed}
          <input type="color" value={common(lights.map(l => l.tint)) ?? '#ffffff'} onChange={e => editLights(l => ({ ...l, tint: e.target.value }))} /></label>
      </>}
      </fieldset>
      {message && <small role="alert">{message}</small>}
    </details>}
    <details open><summary>{tr('Map objects', 'Объекты карты')} · {doc.elements.length + doc.lighting.lights.length}</summary>
      <select aria-label={tr('Map objects', 'Объекты карты')} multiple size={4} value={[...selected]}
        onChange={event => select(new Set(Array.from(event.target.selectedOptions, o => o.value)))}>
        {doc.layers.map(l => {
          const elements = doc.elements.filter(e => e.layer === l.id).map(item => ({ item, label: displayName(item) }));
          const counts = new Map<string, number>();
          for (const { label } of elements) counts.set(label, (counts.get(label) ?? 0) + 1);
          const lightRows = l.id === 'LIGHTING' ? doc.lighting.lights : [];
          if (!elements.length && !lightRows.length) return null;
          return <optgroup key={l.id} label={layerName(l.id) + (l.locked ? ' 🔒' : '')} disabled={l.locked}>
            {elements.map(({ item: e, label }, i) => <option key={e.id} value={e.id}>
              {label}{(counts.get(label) ?? 0) > 1 ? ' · ' + (i + 1) : ''}
              {e.hidden ? ' · ' + tr('Hidden', 'Скрыт') : ''}
            </option>)}
            {lightRows.map((light, i) => <option key={light.id} value={light.id}>{tr('Light', 'Свет')} · {i + 1}</option>)}
          </optgroup>;
        })}
      </select>
    </details>
  </>;
}
