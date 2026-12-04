import { useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject, WheelEvent } from 'react';
import { mapProjectPoint, mapUnprojectPoint, projectedMapBounds, type MapDocument, type MapElement, type MapPoint } from '@nri/contracts/map-studio';
import { renderMapSvg } from '@nri/contracts/map-art';
import { dist, hitElement, itemPosition, type MapTool } from './editorModel';

type Props = {
  doc: MapDocument; tool: MapTool; selected: Set<string>; grid: boolean; roofs: boolean; lights: boolean;
  select: (ids: Set<string>) => void; draw: (points: MapPoint[]) => void; move: (ids: Set<string>, delta: MapPoint) => void;
  drop: (asset: string, point: MapPoint) => void; sample: (p: MapPoint) => void; locked: Set<string>;
  fitRef: RefObject<(() => void) | null>; ru: boolean;
};
type View = { x: number; y: number; width: number; height: number };
type Gesture = {
  id: number; first: MapPoint; points: MapPoint[]; view: View; inverse: DOMMatrix; screenStart: MapPoint;
  pan: boolean; selectBox: boolean; ids: Set<string>;
};

const imageUrl = (markup: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup);
export { imageUrl as mapImageUrl };

export function MapViewport(props: Props) {
  const { doc, tool, selected, grid, roofs, lights, select, draw, move, drop, sample, locked, fitRef, ru } = props;
  const svg = useRef<SVGSVGElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [camera, setCamera] = useState<View | null>(null);
  const [cursor, setCursor] = useState<MapPoint | null>(null);
  const [trail, setTrail] = useState<MapPoint[]>([]);
  const bounds = projectedMapBounds(doc.width, doc.height, doc.projection);
  const pad = doc.projection === 'DIMETRIC' ? 120 : 0;
  const artView = { x: bounds.x - pad, y: bounds.y - pad, width: bounds.width + 2 * pad, height: bounds.height + 2 * pad };
  const home = { x: artView.x - 26, y: artView.y - 26, width: artView.width + 52, height: artView.height + 52 };
  const view = camera ?? home;
  fitRef.current = () => setCamera(null);
  const art = useMemo(() => imageUrl(renderMapSvg(doc, { projection: doc.projection, studio: true, roofs, lighting: lights, grid, standalone: true })), [doc, roofs, lights, grid]);
  const project = (point: MapPoint) => mapProjectPoint(point, doc.projection);
  const screenPoint = (event: { clientX: number; clientY: number }, inverse = svg.current?.getScreenCTM()?.inverse()) =>
    inverse ? new DOMPoint(event.clientX, event.clientY).matrixTransform(inverse) : null;
  const logical = (p: MapPoint) => mapUnprojectPoint(p, doc.projection);
  const clipped = (p: MapPoint) => ({ x: Math.max(0, Math.min(doc.width, p.x)), y: Math.max(0, Math.min(doc.height, p.y)) });
  const inMap = (p: MapPoint) => p.x >= 0 && p.y >= 0 && p.x <= doc.width && p.y <= doc.height;
  const visible = (item: MapElement) => !locked.has(item.layer) && doc.layers.some(layer => layer.id === item.layer && layer.visible) &&
    (roofs || item.kind !== 'PROP' || item.asset !== 'roof');
  const candidate = (p: MapPoint) => [...doc.elements].reverse().filter(visible).find(item => hitElement(item, p, 8));

  function down(event: ReactPointerEvent<SVGSVGElement>) {
    if (gesture.current || event.button > 2) return;
    const inverse = svg.current?.getScreenCTM()?.inverse();
    const projected = screenPoint(event, inverse);
    if (!projected || !inverse) return;
    const point = logical(projected);
    const pan = tool === 'pan' || event.button !== 0 || event.altKey;
    if (!pan && !inMap(point)) return;
    if (!pan && tool === 'sample') { sample(point); return; }
    event.preventDefault();
    event.currentTarget.focus();
    const ids = new Set(event.shiftKey ? selected : []);
    let selectBox = false;
    if (!pan && tool === 'select') {
      const hit = candidate(point);
      if (hit && event.shiftKey && ids.has(hit.id)) { ids.delete(hit.id); select(ids); return; }
      if (hit) {
        if (selected.has(hit.id)) selected.forEach(id => ids.add(id));
        ids.add(hit.id);
      } else selectBox = true;
      select(ids);
    }
    gesture.current = { id: event.pointerId, first: point, points: [point], view, inverse, screenStart: projected, pan, selectBox, ids };
    event.currentTarget.setPointerCapture(event.pointerId);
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
    const p = clipped(point);
    if (dist(active.points.at(-1)!, p) > 4 && active.points.length < 255) active.points.push(p);
    setTrail(tool === 'brush' || tool === 'erase' || tool === 'road' || tool === 'water' ? [...active.points] : [active.first, p]);
  }

  function up(event: ReactPointerEvent<SVGSVGElement>) {
    const active = gesture.current;
    if (!active || active.id !== event.pointerId) return;
    gesture.current = null;
    setTrail([]);
    if (active.pan) return;
    const projected = screenPoint(event);
    if (!projected) return;
    const last = clipped(logical(projected));
    if (tool !== 'select') {
      draw(dist(active.first, last) > .01 ? [...active.points, last] : active.points);
      return;
    }
    const dx = last.x - active.first.x, dy = last.y - active.first.y;
    if (dist(last, active.first) < 3) return;
    if (active.selectBox) {
      const minx = Math.min(last.x, active.first.x), maxx = Math.max(last.x, active.first.x);
      const miny = Math.min(last.y, active.first.y), maxy = Math.max(last.y, active.first.y);
      const ids = new Set(active.ids);
      doc.elements.filter(visible).forEach(item => {
        const { x, y } = itemPosition(item);
        if (x >= minx && x <= maxx && y >= miny && y <= maxy) ids.add(item.id);
      });
      select(ids);
    } else {
      const snap = (value: number) => doc.grid.snap ? Math.round(value / doc.grid.size) * doc.grid.size : value;
      move(active.ids, { x: snap(dx), y: snap(dy) });
    }
  }

  function wheel(event: WheelEvent<SVGSVGElement>) {
    const anchor = screenPoint(event);
    if (!anchor || gesture.current) return;
    const width = Math.min(home.width * 4, Math.max(home.width / 12, view.width * Math.exp(event.deltaY * .0012)));
    const scale = width / view.width;
    setCamera({ x: anchor.x - (anchor.x - view.x) * scale, y: anchor.y - (anchor.y - view.y) * scale, width, height: view.height * scale });
  }

  return <div className="map-viewport">
    <svg ref={svg} aria-label={ru ? 'Холст карты' : 'Map canvas'} data-testid="map-studio-canvas" tabIndex={0}
      viewBox={[view.x, view.y, view.width, view.height].join(' ')} onPointerDown={down} onPointerMove={motion} onPointerUp={up}
      onPointerCancel={() => { gesture.current = null; setTrail([]); }} onLostPointerCapture={() => { gesture.current = null; setTrail([]); }}
      onPointerLeave={() => setCursor(null)} onWheel={wheel} onContextMenu={event => event.preventDefault()}
      onDragOver={event => { if (event.dataTransfer.types.includes('application/x-everdoor-map-prop')) event.preventDefault(); }}
      onDrop={event => {
        const p = screenPoint(event);
        if (!p || !inMap(logical(p))) return;
        const asset = event.dataTransfer.getData('application/x-everdoor-map-prop');
        if (asset) { event.preventDefault(); drop(asset, logical(p)); }
      }}>
      <image href={art} {...artView} pointerEvents="none" />
      {doc.elements.filter(item => selected.has(item.id)).map(item => {
        const p = project(itemPosition(item));
        return <circle key={item.id} cx={p.x} cy={p.y} r={Math.max(7, doc.grid.size / 4)} stroke="#ffe0a2" strokeWidth="2" fill="#ffffff1e" pointerEvents="none" />;
      })}
      {trail.length > 1 && <polyline points={trail.map(p => { const at = project(p); return at.x + ',' + at.y; }).join(' ')} stroke="#ffe0a2" strokeWidth="2" strokeDasharray="5 4" fill="none" pointerEvents="none" />}
    </svg>
    <div className="map-canvas-status">{doc.width} × {doc.height} · {Math.round(100 * home.width / view.width)}% · {cursor ? Math.round(cursor.x) + ', ' + Math.round(cursor.y) : '—'}</div>
  </div>;
}
