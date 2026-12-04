import type { MapBarrier, MapDocument, MapPoint } from '@nri/contracts/map-studio';

const distance = (a: MapPoint, b: MapPoint) => Math.hypot(a.x - b.x, a.y - b.y);

function connectedWalls(doc: MapDocument, id: string) {
  const opening = doc.elements.find((e): e is MapBarrier => e.id === id && e.kind === 'BARRIER');
  if (!opening?.wallRunId || opening.obstacle.kind === 'WALL') return null;
  const { start, end } = opening.obstacle;
  const width = distance(start, end);
  if (!width) return null;
  const ux = (end.x - start.x) / width, uy = (end.y - start.y) / width;
  const along = (p: MapPoint) => (p.x - start.x) * ux + (p.y - start.y) * uy;
  const collinear = (p: MapPoint) => Math.abs((p.x - start.x) * uy - (p.y - start.y) * ux) < .003;
  const walls = doc.elements.filter((e): e is MapBarrier => e.kind === 'BARRIER' && e.wallRunId === opening.wallRunId &&
    e.obstacle.kind === 'WALL' && collinear(e.obstacle.start) && collinear(e.obstacle.end));
  const left = walls.filter(e => distance(e.obstacle.end, start) < .003 && along(e.obstacle.start) < 0);
  const right = walls.filter(e => distance(e.obstacle.start, end) < .003 && along(e.obstacle.end) > width);
  if (left.length !== 1 || right.length !== 1) return null;
  const before = left[0]!, after = right[0]!;
  return { opening, before, after, width, ux, uy, min: along(before.obstacle.start), max: along(after.obstacle.end) };
}

function changeOpening(doc: MapDocument, id: string, dx: number, dy: number, newWidth?: number): MapDocument | null {
  const run = connectedWalls(doc, id);
  if (!run) return null;
  const { opening, before, after, width, ux, uy, min, max } = run;
  const locked = doc.layers.filter(l => l.locked).map(l => l.id);
  if ([opening, before, after].some(e => locked.includes(e.layer))) return doc;
  const center = width / 2;
  const requestedWidth = newWidth ?? width;
  const span = Math.min(requestedWidth, (center - min - 1) * 2, (max - center - 1) * 2);
  if (span < 1) return doc;
  const half = span / 2;
  const midpoint = Math.max(min + 1 + half, Math.min(max - 1 - half, center + dx * ux + dy * uy));
  const at = (offset: number) => ({ x: opening.obstacle.start.x + offset * ux, y: opening.obstacle.start.y + offset * uy });
  const start = at(midpoint - half), end = at(midpoint + half);
  if (distance(start, opening.obstacle.start) < .0001 && distance(end, opening.obstacle.end) < .0001) return doc;
  return { ...doc, elements: doc.elements.map(e => {
    if (e.id === opening.id) return { ...opening, obstacle: { ...opening.obstacle, start, end } };
    if (e.id === before.id) return { ...before, obstacle: { ...before.obstacle, end: start } };
    if (e.id === after.id) return { ...after, obstacle: { ...after.obstacle, start: end } };
    return e;
  }) };
}

export const moveAttachedOpening = (doc: MapDocument, id: string, dx: number, dy: number) => changeOpening(doc, id, dx, dy);
export const resizeAttachedOpening = (doc: MapDocument, id: string, width: number) => changeOpening(doc, id, 0, 0, width);
export const hasAttachedOpening = (doc: MapDocument, id: string) => Boolean(connectedWalls(doc, id));

export function removeMapSelection(doc: MapDocument, ids: ReadonlySet<string>): MapDocument {
  const locked = new Set(doc.layers.filter(l => l.locked).map(l => l.id));
  ids = roomSelection(doc, ids);
  const elements = doc.elements.flatMap(e => {
    if (!ids.has(e.id) || locked.has(e.layer)) return [e];
    const run = e.kind === 'BARRIER' && e.obstacle.kind !== 'WALL' ? connectedWalls(doc, e.id) : null;
    if (!run) return [];
    const intact = [run.before, run.after].find(w => !ids.has(w.id) || locked.has(w.layer));
    if (!intact) return [];
    // Fill only the deleted opening. Both adjoining walls retain their own IDs and properties.
    if (locked.has(intact.layer)) return [e];
    return [{ ...intact, id: crypto.randomUUID(), obstacle: { ...intact.obstacle, start: run.opening.obstacle.start, end: run.opening.obstacle.end } }];
  });
  const lights = locked.has('LIGHTING') ? doc.lighting.lights : doc.lighting.lights.filter(l => !ids.has(l.id));
  return { ...doc, elements, lighting: { ...doc.lighting, lights } };
}

/** Only a room floor owns the linked footprint. Its individual walls remain editable. */
export function roomSelection(doc: MapDocument, selection: ReadonlySet<string>) {
  const ids = new Set(selection);
  const owners = new Set(doc.elements.filter(e => e.kind === 'AREA' && selection.has(e.id) && e.roomId === e.id).map(e => e.id));
  const locked = new Set(doc.layers.filter(l => l.locked).map(l => l.id));
  const blocked = new Set(doc.elements.filter(e => e.roomId && owners.has(e.roomId) && locked.has(e.layer)).map(e => e.roomId));
  for (const e of doc.elements) {
    if (!e.roomId || !owners.has(e.roomId)) continue;
    if (blocked.has(e.roomId)) ids.delete(e.id);
    else ids.add(e.id);
  }
  return ids;
}

/** Legacy documents have no owner references. Offer explicit linking only for an unambiguous closed perimeter. */
export function linkRoomPerimeter(doc: MapDocument, floor: Extract<MapDocument['elements'][number], { kind: 'AREA' }>): MapDocument | null {
  if (floor.roomId || floor.layer !== 'FLOORS') return null;
  const walls = doc.elements.filter((e): e is MapBarrier => e.kind === 'BARRIER' && !e.roomId && !doc.layers.find(l => l.id === e.layer)?.locked);
  const links = new Map<string, string>();
  for (let i = 0; i < floor.points.length; i++) {
    const a = floor.points[i]!, b = floor.points[(i + 1) % floor.points.length]!;
    const length = distance(a, b);
    if (length < 1) return null;
    const dx = (b.x - a.x) / length, dy = (b.y - a.y) / length;
    const offset = (p: MapPoint) => (p.x - a.x) * dx + (p.y - a.y) * dy;
    const onEdge = (p: MapPoint) => Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) < .003;
    const spans = walls.filter(w => onEdge(w.obstacle.start) && onEdge(w.obstacle.end)).map(w => ({
      w, start: offset(w.obstacle.start), end: offset(w.obstacle.end),
    })).filter(s => s.start >= -.003 && s.end <= length + .003 && s.end > s.start)
      .sort((l, r) => l.start - r.start);
    let cursor = 0;
    for (const s of spans) {
      if (Math.abs(s.start - cursor) > .003) return null;
      links.set(s.w.id, spans[0]!.w.id); cursor = s.end;
    }
    if (Math.abs(length - cursor) > .003) return null;
  }
  return { ...doc, elements: doc.elements.map(e => e.id === floor.id ? { ...e, roomId: floor.id } :
    e.kind === 'BARRIER' && links.has(e.id) ? { ...e, roomId: floor.id, wallRunId: links.get(e.id)! } : e) };
}
