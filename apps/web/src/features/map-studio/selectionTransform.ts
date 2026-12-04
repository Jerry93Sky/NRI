import { moveRoomVertex } from './roomVertices';
import { roomSelection } from './openingEditing';
import { fitMapPoint, type MapDocument, type MapElement, type MapPoint } from '@nri/contracts/map-studio';

export type Frame = { center: MapPoint; width: number; depth: number; rotation: number };
export type Handle = 'width' | 'depth' | 'scale' | 'rotate' | `point-${number}`;

const radians = (angle: number) => angle * Math.PI / 180;
const bounded = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max));
const diff = (a: MapPoint, b: MapPoint) => ({ x: a.x - b.x, y: a.y - b.y });

function rotate(point: MapPoint, degrees: number): MapPoint {
  const cos = Math.cos(radians(degrees)), sin = Math.sin(radians(degrees));
  return { x: point.x * cos - point.y * sin, y: point.x * sin + point.y * cos };
}

export function framePoint(frame: Frame, x: number, y: number) {
  const offset = rotate({ x: x * frame.width / 2, y: y * frame.depth / 2 }, frame.rotation);
  return { x: frame.center.x + offset.x, y: frame.center.y + offset.y };
}

export function vertices(item: MapElement) {
  if (item.kind === 'PROP') {
    const frame = { ...item, center: item.at };
    return [framePoint(frame, -1, -1), framePoint(frame, 1, -1), framePoint(frame, 1, 1), framePoint(frame, -1, 1)];
  }
  return item.kind === 'BARRIER' ? [item.obstacle.start, item.obstacle.end] : item.points;
}

export function selectionFrame(elements: MapElement[], lights: MapDocument['lighting']['lights']): Frame | null {
  const single = elements.length === 1 && !lights.length ? elements[0] : null;
  if (single?.kind === 'PROP') return { center: single.at, width: single.width, depth: single.depth, rotation: single.rotation };
  const points = [...elements.flatMap(vertices), ...lights.map(light => light.position)];
  if (!points.length) return null;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const point of points) {
    left = Math.min(left, point.x); top = Math.min(top, point.y);
    right = Math.max(right, point.x); bottom = Math.max(bottom, point.y);
  }
  return { center: { x: (left + right) / 2, y: (top + bottom) / 2 }, width: Math.max(1, right - left), depth: Math.max(1, bottom - top), rotation: 0 };
}

export function transformSelection(doc: MapDocument, ids: Set<string>, frame: Frame, handle: Handle,
  first: MapPoint, last: MapPoint, proportional: boolean, stepAngle: boolean, snap: boolean): MapDocument {
  const locked = new Set(doc.layers.filter(layer => layer.locked).map(layer => layer.id));
  if (!handle.startsWith('point-')) ids = roomSelection(doc, ids);
  const affected = (item: MapElement) => ids.has(item.id) && !locked.has(item.layer);
  if (handle.startsWith('point-')) {
    const index = Number(handle.slice(6));
    const point = fitMapPoint(last, doc, snap);
    const floor = doc.elements.find(e => affected(e) && e.kind === 'AREA' && e.roomId === e.id);
    if (floor?.kind === 'AREA') return moveRoomVertex(doc, floor, index, point);
    return { ...doc, elements: doc.elements.map(item => {
      if (!affected(item) || item.kind === 'PROP') return item;
      if (item.kind === 'BARRIER') return { ...item, obstacle: { ...item.obstacle, [index ? 'end' : 'start']: point } };
      return { ...item, points: item.points.map((previous, i) => i === index ? point : previous) };
    }) };
  }
  const a = rotate(diff(first, frame.center), -frame.rotation);
  const b = rotate(diff(last, frame.center), -frame.rotation);
  let sx = 1, sy = 1, angle = 0;
  if (handle === 'rotate') {
    angle = (Math.atan2(b.y, b.x) - Math.atan2(a.y, a.x)) * 180 / Math.PI;
    if (stepAngle) angle = Math.round(angle / 15) * 15;
  } else {
    if (handle !== 'depth') sx = bounded(b.x / (a.x || 1), 1 / frame.width, 4096 / frame.width);
    if (handle !== 'width') sy = bounded(b.y / (a.y || 1), 1 / frame.depth, 4096 / frame.depth);
    if (proportional) {
      const ratio = handle === 'width' ? sx : handle === 'depth' ? sy :
        bounded((a.x * b.x + a.y * b.y) / (a.x * a.x + a.y * a.y || 1), 0, 4096);
      sx = sy = bounded(ratio, Math.max(1/frame.width, 1/frame.depth), Math.min(4096/frame.width, 4096/frame.depth));
    }
  }
  const mapPoint = (point: MapPoint) => {
    const local = rotate(diff(point, frame.center), -frame.rotation);
    const offset = rotate({ x: local.x * sx, y: local.y * sy }, frame.rotation + angle);
    return { x: frame.center.x + offset.x, y: frame.center.y + offset.y };
  };
  return { ...doc, elements: doc.elements.map(item => {
    if (!affected(item)) return item;
    if (item.kind === 'PROP') return { ...item, at: mapPoint(item.at), width: bounded(item.width * sx, 1, 4096),
      depth: bounded(item.depth * sy, 1, 4096), rotation: (item.rotation + angle) % 360 };
    if (item.kind === 'BARRIER') return { ...item, obstacle: { ...item.obstacle, start: mapPoint(item.obstacle.start), end: mapPoint(item.obstacle.end) } };
    return { ...item, points: item.points.map(mapPoint) };
  }), lighting: { ...doc.lighting, lights: doc.lighting.lights.map(light => ids.has(light.id) && !locked.has('LIGHTING')
    ? { ...light, position: mapPoint(light.position) } : light) } };
}
