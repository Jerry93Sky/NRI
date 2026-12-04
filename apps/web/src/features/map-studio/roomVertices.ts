import { partitionedRoom } from './roomPartition';
import { simpleRoom } from '@nri/contracts/map-studio';
import type { MapBarrier, MapDocument, MapElement, MapPoint } from '@nri/contracts/map-studio';

type Floor = Extract<MapElement, { kind: 'AREA' }>;
const epsilon = .003;
const distance = (a: MapPoint, b: MapPoint) => Math.hypot(a.x - b.x, a.y - b.y);
function adjacent(doc: MapDocument, floor: Floor, index: number) {
  if (partitionedRoom(doc, floor)) return null;
  const prev = floor.points.at(index - 1)!, corner = floor.points[index]!, next = floor.points[(index + 1) % floor.points.length]!;
  const walls = doc.elements.filter((e): e is MapBarrier => e.roomId === floor.id && e.kind === 'BARRIER');
  const match = (a: MapPoint, b: MapPoint) => walls.filter(w =>
    distance(w.obstacle.start, a) < epsilon && distance(w.obstacle.end, b) < epsilon ||
    distance(w.obstacle.start, b) < epsilon && distance(w.obstacle.end, a) < epsilon);
  const a = match(prev, corner), b = match(corner, next);
  if (a.length !== 1 || b.length !== 1 || a[0]!.obstacle.kind !== 'WALL' || b[0]!.obstacle.kind !== 'WALL') return null;
  if ([floor.layer, a[0]!.layer, b[0]!.layer].some(id => doc.layers.find(l => l.id === id)?.locked)) return null;
  if (doc.elements.some(e => e.roomId === floor.id && e.kind === 'PROP' && e.asset === 'roof')) return null;
  return [a[0]!, b[0]!];
}

export const canEditRoomVertex = (doc: MapDocument, floor: Floor, index: number) => Boolean(adjacent(doc, floor, index));

export function moveRoomVertex(doc: MapDocument, floor: Floor, index: number, point: MapPoint): MapDocument {
  const old = floor.points[index];
  if (!old || point.x < 0 || point.x > doc.width || point.y < 0 || point.y > doc.height) return doc;
  const walls = adjacent(doc, floor, index);
  if (!walls) return doc;
  const points = floor.points.map((p, i) => i === index ? point : p);
  if (!simpleRoom(points)) return doc;
  return { ...doc, elements: doc.elements.map(e => {
    if (e.id === floor.id) return { ...floor, points };
    if (e.kind !== 'BARRIER' || !walls.includes(e)) return e;
    const field = distance(e.obstacle.start, old) < epsilon ? 'start' : 'end';
    return { ...e, obstacle: { ...e.obstacle, [field]: point } };
  }) };
}
