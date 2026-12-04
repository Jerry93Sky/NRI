import { mapLimits, type MapBarrier, type MapDocument, type MapElement, type MapPoint } from '@nri/contracts/map-studio';

export type RoomFloor = Extract<MapElement, { kind: 'AREA' }>;
type Axis = 'x' | 'y';
type Bounds = { x: [number, number]; y: [number, number] };
type Reason = 'geometry' | 'locked' | 'obstruction' | 'surfaces' | 'short';
type PartitionPlan = { mode: 'split' | 'join'; apply: () => MapDocument } | { mode: 'blocked'; reason: Reason };

const near = (a: number, b: number) => Math.abs(a - b) <= .002;
const samePoint = (a: MapPoint, b: MapPoint) => near(a.x, b.x) && near(a.y, b.y);
function rectangle(floor: RoomFloor): Bounds | null {
  if (floor.points.length !== 4) return null;
  const xs = floor.points.map(p => p.x), ys = floor.points.map(p => p.y);
  const x: [number, number] = [Math.min(...xs), Math.max(...xs)];
  const y: [number, number] = [Math.min(...ys), Math.max(...ys)];
  const corners = new Set<string>();
  for (const [i, p] of floor.points.entries()) {
    if (!x.some(v => near(v, p.x)) || !y.some(v => near(v, p.y))) return null;
    const next = floor.points[(i + 1) % 4]!;
    if (!near(p.x, next.x) && !near(p.y, next.y)) return null;
    corners.add([near(p.x, x[0]), near(p.y, y[0])].join('/'));
  }
  return corners.size === 4 ? { x, y } : null;
}
function hasSegment(wall: MapBarrier, a: MapPoint, b: MapPoint) {
  const { start, end } = wall.obstacle;
  return samePoint(start, a) && samePoint(end, b) || samePoint(start, b) && samePoint(end, a);
}
function union(a: Bounds, b: Bounds): Bounds {
  return { x: [Math.min(a.x[0], b.x[0]), Math.max(a.x[1], b.x[1])],
    y: [Math.min(a.y[0], b.y[0]), Math.max(a.y[1], b.y[1])] };
}
function boundary(box: Bounds) {
  return [{ x: box.x[0], y: box.y[0] }, { x: box.x[1], y: box.y[0] },
    { x: box.x[1], y: box.y[1] }, { x: box.x[0], y: box.y[1] }];
}
function intersects(box: Bounds, wall: MapBarrier) {
  let lo = 0, hi = 1;
  for (const axis of ['x','y'] as const) {
    const start = wall.obstacle.start[axis], delta = wall.obstacle.end[axis] - start;
    if (near(delta, 0)) { if (start < box[axis][0] - .002 || start > box[axis][1] + .002) return false; continue; }
    const a = (box[axis][0] - start) / delta, b = (box[axis][1] - start) / delta;
    lo = Math.max(lo, Math.min(a,b)); hi = Math.min(hi, Math.max(a,b));
  }
  return lo <= hi + .000001;
}
export function partitionedRoom(doc: MapDocument, floor: RoomFloor) {
  return !!floor.roomId && doc.elements.some(e => e.id !== floor.id && e.kind === 'AREA' && e.roomId === floor.roomId);
}

export function planRoomPartition(doc: MapDocument, floor: RoomFloor, axis: Axis): PartitionPlan {
  const blocked = (reason: Reason): PartitionPlan => ({ mode: 'blocked', reason });
  if (!floor.roomId || !doc.elements.includes(floor)) return blocked('geometry');
  const members = doc.elements.filter(e => e.roomId === floor.roomId);
  const floors = members.filter(e => e.kind === 'AREA');
  const a = floors.find(e => e.roomId === e.id), b = floors.find(e => e !== a);
  if (!a || floors.length > 2 || members.some(e => e.kind !== 'AREA' && e.kind !== 'BARRIER')) return blocked('geometry');
  const ga = rectangle(a), gb = b && rectangle(b);
  if (!ga || b && !gb) return blocked('geometry');
  if (members.some(e => e.locked || doc.layers.find(l => l.id === e.layer)?.locked)) return blocked('locked');
  const outer = gb ? union(ga, gb) : ga;
  const walls = members.filter(e => e.kind === 'BARRIER');
  if (walls.length !== (b ? 5 : 4) || walls.some(w => w.obstacle.kind !== 'WALL')) return blocked('geometry');
  const edges = boundary(outer);
  const perimeter = edges.map((p,i) => walls.find(w => !w.partition && hasSegment(w,p,edges[(i+1)%4]!)));
  if (perimeter.some(w => !w)) return blocked('geometry');
  if (doc.elements.some(e => e.kind === 'BARRIER' && e.roomId !== floor.roomId && intersects(outer,e))) return blocked('obstruction');

  if (b && gb) {
    const shared = (['x','y'] as const).find(k => {
      const other = k === 'x' ? 'y' : 'x';
      return near(ga[other][0],gb[other][0]) && near(ga[other][1],gb[other][1]) &&
        (near(ga[k][1],gb[k][0]) || near(ga[k][0],gb[k][1]));
    });
    if (!shared) return blocked('geometry');
    const join = Math.max(ga[shared][0],gb[shared][0]);
    const divider = walls.find(w => w.partition && hasSegment(w,{ x:outer.x[0], y:outer.y[0], [shared]:join }, { x:outer.x[1], y:outer.y[1], [shared]:join }));
    if (!divider) return blocked('geometry');
    for (const k of ['layer','material','resourceId','textureScale','textureRotation','groupId','gmOnly'] as const) if (a[k] !== b[k]) return blocked('surfaces');
    if (JSON.stringify(a.properties ?? []) !== JSON.stringify(b.properties ?? [])) return blocked('surfaces');
    const restored = a.points.map(p => ({ x: outer.x[near(p.x,ga.x[0]) ? 0 : 1], y: outer.y[near(p.y,ga.y[0]) ? 0 : 1] }));
    return { mode:'join', apply: () => ({ ...doc, elements: doc.elements.filter(e => e !== b && e !== divider).map(e => e === a ? { ...a, points:restored } : e) }) };
  }
  if (outer[axis][1] - outer[axis][0] < 16 || doc.elements.length + 2 > mapLimits.elements) return blocked('short');
  const template = perimeter[0]!;
  if (walls.some(w => w.layer !== template.layer || !!w.gmOnly !== !!template.gmOnly ||
    w.obstacle.visibility !== template.obstacle.visibility || w.obstacle.blocksMovement !== template.obstacle.blocksMovement ||
    w.obstacle.blocksVision !== template.obstacle.blocksVision)) return blocked('geometry');
  const mid = (outer[axis][0] + outer[axis][1]) / 2;
  return { mode:'split', apply: () => {
    const second: RoomFloor = { ...a, id:crypto.randomUUID(), points:a.points.map(p => ({ ...p, [axis]:Math.max(p[axis],mid) })) };
    const first = { ...a, points:a.points.map(p => ({ ...p, [axis]:Math.min(p[axis],mid) })) };
    const divider: MapBarrier = { ...template, id:crypto.randomUUID(), wallRunId:undefined, partition:true,
      obstacle:{ ...template.obstacle, start:{x:outer.x[0], y:outer.y[0], [axis]:mid}, end:{x:outer.x[1], y:outer.y[1], [axis]:mid} } };
    return { ...doc, elements: doc.elements.flatMap((e):MapElement[] => e === a ? [first,second] : [e]).concat(divider) };
  } };
}
