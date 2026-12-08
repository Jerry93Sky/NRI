import { canInstanceFigures, DenseMapFigures, terrainOnly } from './DenseMapFigures';
import { canEditRoomVertex } from './roomVertices';
import { mapMediaDragType } from './MediaCatalog';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject, WheelEvent } from 'react';
import { simpleRoom, fitMapPoint, mapDocumentSchema, mapProjectPoint, mapUnprojectPoint, projectedMapBounds, type MapDocument, type MapElement, type MapPoint } from '@nri/contracts/map-studio';
import { mapArtworkPadding, mapImageFrame, renderMapSvg, type BuildingPreview } from '@nri/contracts/map-art';
import { dist, hitElement, itemPosition, moveElements, type MapTool } from './editorModel';
import { framePoint, selectionFrame, transformSelection, vertices, type Frame, type Handle } from './selectionTransform';

type Props = {
  structure: BuildingPreview & { instruction?: string | undefined }; doc: MapDocument; tool: MapTool; selected: Set<string>; grid: boolean; roofs: boolean; lights: boolean;
  select: (ids: Set<string>) => void; draw: (points: MapPoint[]) => void; commit: (doc: MapDocument) => void;
  drop: (asset: string, point: MapPoint, isMedia?: boolean) => void; sample: (p: MapPoint) => void; locked: Set<string>;
  focusRef: RefObject<((ids: Set<string>) => void) | null>; fitRef: RefObject<(() => void) | null>; ru: boolean; aspectLocked: boolean;
  report: (message: string) => void; remove: () => void; duplicate: () => void;
};
type View = { x: number; y: number; width: number; height: number };
type Gesture = {
  id: number; first: MapPoint; points: MapPoint[]; view: View; inverse: DOMMatrix; screenStart: MapPoint;
  pan: boolean; selectBox: boolean; ids: Set<string>; frame: Frame | null; handle: Handle | undefined; doc: MapDocument;
};
type Modifiers = { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean };
const imageUrl = (markup: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup);
export { imageUrl as mapImageUrl };

export function MapViewport(props: Props) {
  const { structure, doc, tool, selected, grid, roofs, lights, select, draw, commit, drop, sample, locked, fitRef, ru, aspectLocked } = props;
  const drawingContour = tool === 'polygonRoom' || tool === 'building';
  const svg = useRef<SVGSVGElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [camera, setCamera] = useState<View | null>(null);
  const [cursor, setCursor] = useState<MapPoint | null>(null);
  const [trail, setTrail] = useState<MapPoint[]>([]);
  const [polygon, setPolygon] = useState<MapPoint[]>([]);
  useEffect(() => { setPolygon([]); }, [tool]);
  const finishPolygon = () => {
    if (!simpleRoom(polygon)) { props.report(ru ? 'Контур должен содержать 3–32 разных угла без пересечений.' : 'Use 3–32 distinct corners without intersections.'); return; }
    draw(polygon);
  };
  const [preview, setPreview] = useState<MapDocument | null>(null);
  const [menu, setMenu] = useState<MapPoint | null>(null);
  const [size, setSize] = useState({ width: 800, height: 600 });
  const queued = useRef<number | null>(null);
  useEffect(() => {
    const element = svg.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => { if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height }); });
    observer.observe(element);
    return () => { observer.disconnect(); if (queued.current !== null) cancelAnimationFrame(queued.current); };
  }, []);
  const display = preview ?? doc;
  const bounds = projectedMapBounds(doc.width, doc.height, doc.projection);
  const pad = mapArtworkPadding(doc.projection, structure);
  const artView = useMemo(() => ({ x: bounds.x - pad, y: bounds.y - pad, width: bounds.width + 2 * pad, height: bounds.height + 2 * pad }), [bounds.x,bounds.y,bounds.width,bounds.height,pad]);
  const home = { x: artView.x - 26, y: artView.y - 26, width: artView.width + 52, height: artView.height + 52 };
  const view = camera ?? home;
  const pixel = Math.max(view.width / Math.max(1, size.width), view.height / Math.max(1, size.height));
  fitRef.current = () => setCamera(null);
  // The committed board stays cached between pointer events. Render the moving pieces
  // on a translucent overlay until pointer-up restores the authoritative layer order.
  const changedItems = preview?.elements.filter((item, index) => item !== doc.elements[index]) ?? [];
  const changedLights = preview?.lighting.lights.filter((light, index) => light !== doc.lighting.lights[index]) ?? [];
  const instanced=useMemo(()=>!structure.buildings.length && canInstanceFigures(doc,lights),[doc,lights,structure.buildings.length]);
  const moving = instanced && changedItems.every(item=>item.kind==='PROP'||item.kind==='BARRIER') && !changedLights.length ? '' : [...changedItems, ...changedLights].map(item => item.id).join(',');
  const art = useMemo(() => {
    const ids = new Set(moving.split(','));
    const background = moving ? { ...doc, elements: doc.elements.filter(item => !ids.has(item.id)),
      lighting: { ...doc.lighting, lights: doc.lighting.lights.filter(item => !ids.has(item.id)) } } : doc;
    return imageUrl(renderMapSvg(instanced ? terrainOnly(background) : background, { projection: doc.projection, studio: true, roofs, lighting: lights, grid, standalone: true, structure }));
  }, [doc, roofs, lights, grid, moving, instanced, structure]);
  const overlay = useMemo(() => {
    if (!preview || !moving) return null;
    const ids = new Set(moving.split(','));
    return imageUrl(renderMapSvg({ ...preview, elements: (instanced ? terrainOnly(preview) : preview).elements.filter(item => ids.has(item.id)),
      lighting: { ...preview.lighting, lights: preview.lighting.lights.filter(item => ids.has(item.id)) } },
      { projection: preview.projection, studio: true, roofs, lighting: lights, standalone: true, overlay: true }));
  }, [preview, moving, roofs, lights, instanced]);
  const project = (point: MapPoint) => mapProjectPoint(point, doc.projection);
  const screenPoint = (event: { clientX: number; clientY: number }, inverse = svg.current?.getScreenCTM()?.inverse()) =>
    inverse ? new DOMPoint(event.clientX, event.clientY).matrixTransform(inverse) : null;
  const logical = (p: MapPoint) => mapUnprojectPoint(p, doc.projection);
  const clipped = (p: MapPoint) => ({ x: Math.max(0, Math.min(doc.width, p.x)), y: Math.max(0, Math.min(doc.height, p.y)) });
  const inMap = (p: MapPoint) => p.x >= 0 && p.y >= 0 && p.x <= doc.width && p.y <= doc.height;
  const layers = new Set(doc.layers.filter(layer => layer.visible && !layer.locked).map(layer => layer.id));
  const visible = (item: MapElement) => !item.hidden && !item.locked && layers.has(item.layer) && (roofs || item.kind !== 'PROP' || item.asset !== 'roof');
  const showLights = lights && layers.has('LIGHTING');
  const selectedItems = display.elements.filter(item => selected.has(item.id) && visible(item));
  const selectedLights = showLights ? display.lighting.lights.filter(light => selected.has(light.id)) : [];
  const frame = selectionFrame(selectedItems, selectedLights);
  const single = selectedItems.length === 1 && !selectedLights.length ? selectedItems[0] : null;
  const selectedProp = single?.kind === 'PROP';
  const pointEditing = single && !selectedProp && !(single.kind === 'BARRIER' && single.wallRunId);
  const canScale = Boolean(selectedProp || selectedItems.length + selectedLights.length > 1 || single?.kind === 'AREA' && single.roomId === single.id);
  props.focusRef.current = ids => {
    const focused = selectionFrame(doc.elements.filter(item => ids.has(item.id)), doc.lighting.lights.filter(light => ids.has(light.id)));
    if (!focused) return;
    const point = project(focused.center);
    setCamera({ ...view, x: point.x - view.width / 2, y: point.y - view.height / 2 });
  };
  function candidates(point: MapPoint) {
    const tol = pixel * 5;
    const hits = [...doc.elements].reverse().filter(item => {
      if (!visible(item)) return false;
      if (item.kind === 'PROP' && item.resourceId) {
        const resource = doc.resources?.find(r => r.id === item.resourceId);
        if (resource && (resource.anchorX !== undefined || resource.anchorY !== undefined)) {
          const frame = mapImageFrame(doc.projection, item.width, item.depth, item.elevation, item.rotation, resource);
          const base = project(item.at), cursor = project(point);
          const dx = cursor.x - base.x, dy = cursor.y - base.y;
          const angle = frame.rotation * Math.PI / 180;
          const x = (dx * Math.cos(angle) + dy * Math.sin(angle)) * (item.flipX ? -1 : 1) + frame.width * frame.anchorX;
          const y = (-dx * Math.sin(angle) + dy * Math.cos(angle) - frame.centerY) * (item.flipY ? -1 : 1) + frame.height * frame.anchorY;
          return x >= -tol && x <= frame.width + tol && y >= -tol && y <= frame.height + tol;
        }
      }
      if (hitElement(item, point, tol)) return true;
      if (item.kind !== 'PROP' || doc.projection !== 'DIMETRIC') return false;
      const p = project(point), anchor = project(item.at);
      const z = Math.max(0, Math.min(item.elevation, anchor.y - p.y));
      return hitElement(item, mapUnprojectPoint(p, doc.projection, z), tol);
    });
    const lightIds = showLights ? doc.lighting.lights.filter(light => dist(project(light.position), project(point)) < 10 * pixel).map(light => light.id) : [];
    return [...lightIds, ...hits.map(hit => hit.id)];
  }

  function cancel() {
    gesture.current = null;
    if (queued.current !== null) cancelAnimationFrame(queued.current);
    queued.current = null; setTrail([]); setPreview(null);
  }
  function down(event: ReactPointerEvent<SVGSVGElement>) {
    if (gesture.current || event.button > 1) return;
    setMenu(null);
    const inverse = svg.current?.getScreenCTM()?.inverse();
    const projected = screenPoint(event, inverse);
    if (!projected || !inverse) return;
    const point = logical(projected);
    const handle = (event.target as Element).closest('[data-handle]')?.getAttribute('data-handle') as Handle | null;
    const pan = tool === 'pan' || event.button === 1;
    const hits = tool === 'select' && !pan && !handle ? candidates(point) : [];
    if (!pan && !inMap(point) && !handle && !hits.length) return;
    if (!pan && drawingContour) {
      event.preventDefault(); event.currentTarget.focus();
      const p = fitMapPoint(point, doc);
      if (polygon.length >= 3 && dist(project(p), project(polygon[0]!)) <= pixel * 10) finishPolygon();
      else if (polygon.length < 32 && !polygon.some(previous => dist(p, previous) < .01)) setPolygon([...polygon, p]);
      return;
    }
    if (!pan && tool === 'sample') { sample(point); return; }
    event.preventDefault(); event.currentTarget.focus();
    const ids = new Set(event.shiftKey || handle ? selected : []);
    let selectBox = false;
    if (!pan && tool === 'select' && !handle) {
      const currentIndex = hits.findIndex(id => selected.has(id));
      const hit = hits[event.altKey ? (currentIndex + 1) % hits.length : 0];
      const group = doc.elements.find(item => item.id === hit)?.groupId;
      const peers = group && !event.altKey ? doc.elements.filter(item => item.groupId === group && visible(item)).map(item => item.id) : hit ? [hit] : [];
      if (hit && event.shiftKey && ids.has(hit)) { peers.forEach(id => ids.delete(id)); select(ids); return; }
      if (hit) {
        if (selected.has(hit)) selected.forEach(id => ids.add(id));
        peers.forEach(id => ids.add(id));
      } else selectBox = true;
      select(ids);
    }
    gesture.current = { id: event.pointerId, first: point, points: [point], view, inverse, screenStart: projected, pan, selectBox, ids, frame, doc, handle: handle ?? undefined };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function transformed(active: Gesture, end: MapPoint, mods: Modifiers) {
    const snap = active.doc.grid.snap && !mods.ctrlKey && !mods.metaKey;
    if (active.handle && active.frame) return transformSelection(active.doc, active.ids, active.frame, active.handle, active.first, end,
      aspectLocked || mods.shiftKey || active.ids.size > 1, mods.shiftKey, snap);
    const delta = (n: number) => snap ? Math.round(n / active.doc.grid.size) * active.doc.grid.size : n;
    return moveElements(active.doc, active.ids, delta(end.x - active.first.x), delta(end.y - active.first.y));
  }
  function motion(event: ReactPointerEvent<SVGSVGElement>) {
    const projected = screenPoint(event);
    if (!projected) return;
    const point = logical(projected);
    setCursor(inMap(point) ? point : null);
    const active = gesture.current;
    if (!active || active.id !== event.pointerId) return;
    if (active.pan) {
      const now = screenPoint(event, active.inverse);
      if (now) setCamera({ ...active.view, x: active.view.x - now.x + active.screenStart.x, y: active.view.y - now.y + active.screenStart.y });
      return;
    }
    if (tool === 'select' && !active.selectBox) {
      if (queued.current !== null) cancelAnimationFrame(queued.current);
      const mods = { ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey };
      queued.current = requestAnimationFrame(() => { queued.current = null; setPreview(transformed(active, point, mods)); });
      return;
    }
    const p = clipped(point);
    if (dist(active.points.at(-1)!, p) > 4 && active.points.length < 255) active.points.push(p);
    setTrail(tool === 'brush' || tool === 'erase' || tool === 'road' || tool === 'water' ? [...active.points] : [active.first, p]);
  }
  const commitTransform = (next: MapDocument) => {
    if (next === doc) return;
    if (!mapDocumentSchema.safeParse(next).success) {
      props.report(ru ? 'Изменение выходит за границы карты или создаёт недопустимую геометрию.' : 'The edit exceeds the map bounds or creates invalid geometry.');
      return;
    }
    props.report(''); commit(next);
  };
  function up(event: ReactPointerEvent<SVGSVGElement>) {
    const active = gesture.current;
    if (!active || active.id !== event.pointerId) return;
    cancel();
    if (active.pan || active.doc !== doc) return;
    const projected = screenPoint(event);
    if (!projected) return;
    const point = logical(projected);
    if (tool !== 'select') {
      const last = clipped(point);
      draw(dist(active.first, last) > .01 ? [...active.points, last] : active.points);
      return;
    }
    if (dist(active.screenStart, projected) < 2 * pixel) return;
    if (!active.selectBox) { commitTransform(transformed(active, point, event)); return; }
    const start = active.screenStart;
    const inside = (p: MapPoint) => {
      const { x, y } = project(p);
      return x >= Math.min(start.x, projected.x) && x <= Math.max(start.x, projected.x) && y >= Math.min(start.y, projected.y) && y <= Math.max(start.y, projected.y);
    };
    const ids = new Set(active.ids);
    doc.elements.filter(visible).forEach(item => { if (inside(itemPosition(item)) || vertices(item).some(inside)) ids.add(item.id); });
    if (showLights) doc.lighting.lights.forEach(light => { if (inside(light.position)) ids.add(light.id); });
    select(ids);
  }

  function wheel(event: WheelEvent<SVGSVGElement>) {
    const anchor = screenPoint(event);
    if (!anchor || gesture.current) return;
    const width = Math.min(home.width * 4, Math.max(home.width / 12, view.width * Math.exp(event.deltaY * .0012)));
    const scale = width / view.width;
    setCamera({ x: anchor.x - (anchor.x - view.x) * scale, y: anchor.y - (anchor.y - view.y) * scale, width, height: view.height * scale });
  }
  function handleAt(name: Handle, p: MapPoint, label: string, color = '#ffdda0') {
    return <g key={name} data-handle={name} data-testid={'map-handle-' + name} style={{ cursor: name === 'rotate' ? 'grab' : 'crosshair' }}>
      <title>{label}</title><circle cx={p.x} cy={p.y} r={8 * pixel} fill="transparent" />
      <circle cx={p.x} cy={p.y} r={4.5 * pixel} stroke="#29271e" strokeWidth={1.6 * pixel} fill={color} />
    </g>;
  }
  const coords = (points: MapPoint[]) => points.map(p => { const at = project(p); return at.x + ',' + at.y; }).join(' ');
  const corner = (x: number, y: number) => framePoint(frame!, x, y);
  // Keep the grab target at the object center clear when a whole large board is fitted.
  const controlAt = (x: number, y: number) => {
    const center = project(frame!.center), edge = project(corner(x, y));
    const distance = dist(center, edge);
    const scale = Math.max(1, (x && y ? 36 : 22) * pixel / Math.max(distance, .0001));
    return { x: center.x + (edge.x - center.x) * scale, y: center.y + (edge.y - center.y) * scale };
  };
  const rotationBase = frame && controlAt(0, -1);
  const rotationEnd = rotationBase && { x: rotationBase.x, y: rotationBase.y - 24 * pixel };
  return <div className="map-viewport">
    <svg ref={svg} aria-label={ru ? 'Холст карты' : 'Map canvas'} data-testid="map-studio-canvas" tabIndex={0}
      style={{ cursor: tool === 'pan' ? 'grab' : tool === 'select' ? 'default' : 'crosshair' }}
      viewBox={[view.x, view.y, view.width, view.height].join(' ')} onPointerDown={down} onPointerMove={motion} onPointerUp={up}
      onPointerCancel={cancel} onLostPointerCapture={cancel} onPointerLeave={() => setCursor(null)} onWheel={wheel}
      onKeyDown={event => {
        if (drawingContour && event.key === 'Enter') { event.preventDefault(); finishPolygon(); return; }
        if (event.key === 'Escape') { cancel(); setMenu(null); setPolygon([]); }
        const keys: Record<string, MapPoint> = { ArrowRight: { x: 1, y: 0 }, ArrowLeft: { x: -1, y: 0 }, ArrowDown: { x: 0, y: 1 }, ArrowUp: { x: 0, y: -1 } };
        const delta = keys[event.key];
        if (!delta || !selected.size || tool !== 'select' || gesture.current) return;
        event.preventDefault();
        const step = event.shiftKey ? doc.grid.size : 1;
        commitTransform(moveElements(doc, selected, delta.x * step, delta.y * step));
      }}
      onContextMenu={event => {
        event.preventDefault();
        if (tool !== 'select') return;
        const p = screenPoint(event), parent = event.currentTarget.parentElement?.getBoundingClientRect();
        if (!p || !parent) return;
        const hit = candidates(logical(p))[0];
        if (!hit) { setMenu(null); return; }
        if (!selected.has(hit)) select(new Set([hit]));
        setMenu({ x: Math.min(event.clientX - parent.left, parent.width - 130), y: Math.min(event.clientY - parent.top, parent.height - 70) });
      }}
      onDragOver={event => { if (event.dataTransfer.types.some(type => type === 'application/x-everdoor-map-prop' || type === mapMediaDragType)) event.preventDefault(); }}
      onDrop={event => {
        const p = screenPoint(event);
        if (!p || !inMap(logical(p))) return;
        const media = event.dataTransfer.getData(mapMediaDragType);
        const asset = media || event.dataTransfer.getData('application/x-everdoor-map-prop');
        if (asset) { event.preventDefault(); drop(asset, logical(p), Boolean(media)); }
      }}>
      <image href={art} {...artView} pointerEvents="none" />
      {instanced && <DenseMapFigures doc={doc} items={display.elements} view={artView} roofs={roofs}/>}
      {overlay && <image href={overlay} {...artView} opacity=".9" pointerEvents="none" />}
      {tool === 'select' && showLights && display.lighting.lights.map(light => {
        const p = project(light.position);
        return <circle key={light.id} cx={p.x} cy={p.y} r={5 * pixel} fill={light.tint} stroke={selected.has(light.id) ? '#fff' : '#382c27'} strokeWidth={2 * pixel} pointerEvents="none" />;
      })}
      {tool === 'select' && frame && <>
        <polygon points={coords([corner(-1,-1), corner(1,-1), corner(1,1), corner(-1,1)])} stroke="#ffdda0" strokeWidth={1.5 * pixel} strokeDasharray={pixel * 5} fill="none" pointerEvents="none" />
        <circle cx={project(frame.center).x} cy={project(frame.center).y} r={3 * pixel} fill="#fff3c9" stroke="#382c27" strokeWidth={pixel} pointerEvents="none" />
        {canScale && <>
          {selectedItems.length < 2 && !selectedLights.length && handleAt('width', controlAt(1,0), ru ? 'Ширина' : 'Width')}
          {selectedItems.length < 2 && !selectedLights.length && handleAt('depth', controlAt(0,1), ru ? 'Глубина' : 'Depth')}
          {handleAt('scale', controlAt(1,1), ru ? 'Масштаб' : 'Scale')}
          {rotationBase && rotationEnd && <><line x1={rotationBase.x} y1={rotationBase.y} x2={rotationEnd.x} y2={rotationEnd.y} stroke="#9cdccf" strokeWidth={pixel} pointerEvents="none" />
            {handleAt('rotate', rotationEnd, ru ? 'Поворот · Shift 15°' : 'Rotate · Shift 15°', '#9cdccf')}</>}
        </>}
        {pointEditing && vertices(single!).map((p, index) => single?.kind === 'AREA' && single.roomId && !canEditRoomVertex(doc, single, index)
          ? null : handleAt(`point-${index}`, project(p), (ru ? 'Точка ' : 'Point ') + (index + 1), '#9cdccf'))}
      </>}
      {drawingContour && polygon.length > 0 && <g pointerEvents="none">
        <polygon points={coords(polygon)} fill="#d2a25d33" stroke="#ffe0a2" strokeWidth={pixel * 2} />
        {cursor && <polyline points={coords([polygon.at(-1)!, cursor])} fill="none" stroke="#ffe0a2" strokeDasharray="4 4" strokeWidth={pixel} />}
        {polygon.map((p, i) => <circle key={i} cx={project(p).x} cy={project(p).y} r={pixel * 4} fill={i ? '#ffd486' : '#9cdccf'} />)}
      </g>}
      {trail.length > 1 && (gesture.current?.selectBox ? <rect
        x={Math.min(project(trail[0]!).x, project(trail.at(-1)!).x)} y={Math.min(project(trail[0]!).y, project(trail.at(-1)!).y)}
        width={Math.abs(project(trail.at(-1)!).x - project(trail[0]!).x)} height={Math.abs(project(trail.at(-1)!).y - project(trail[0]!).y)}
        stroke="#ffe0a2" strokeWidth={pixel} fill="#ffe0a222" pointerEvents="none" /> :
        <polyline points={coords(trail)} stroke="#ffe0a2" strokeWidth={2 * pixel} strokeDasharray="5 4" fill="none" pointerEvents="none" />)}
    </svg>
    {drawingContour && <div className="map-polygon-options">
      <small>{ru ? 'Отметьте углы по порядку' : 'Click the corners in order'}</small>
      <button disabled={polygon.length < 3} onClick={finishPolygon}>{tool === 'building' ? (ru ? 'Замкнуть контур' : 'Finish contour') : (ru ? 'Замкнуть комнату' : 'Finish room')}</button>
      {polygon.length > 0 && <button onClick={() => setPolygon(polygon.slice(0,-1))}>{ru ? 'Убрать точку' : 'Remove last point'}</button>}
    </div>}
    {structure.instruction && <div className="map-polygon-options" role="status">{structure.instruction}</div>}
    {menu && <div role="group" style={{ position: 'absolute', top: menu.y, left: menu.x, display: 'grid', background: 'var(--surface, #282824)', zIndex: 2 }}>
      <button onClick={() => { props.duplicate(); setMenu(null); }}>{ru ? 'Дублировать' : 'Duplicate'}</button>
      <button onClick={() => { props.remove(); setMenu(null); }}>{ru ? 'Удалить' : 'Delete'}</button>
    </div>}
    <div className="map-canvas-status">{doc.width} × {doc.height} · {Math.round(100 * home.width / view.width)}% · {cursor ? Math.round(cursor.x) + ', ' + Math.round(cursor.y) : '—'}</div>
  </div>;
}
