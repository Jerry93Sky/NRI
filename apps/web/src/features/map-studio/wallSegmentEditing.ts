import { mapBarrierFinishAsset, mapFinishesFor, mapLimits, type MapBarrier, type MapDocument, type MapPoint } from '@nri/contracts/map-studio';

const distance = (a: MapPoint, b: MapPoint) => Math.hypot(a.x - b.x, a.y - b.y);
function editable(doc: MapDocument, wall: MapBarrier) {
  return doc.elements.includes(wall) && !wall.locked && !doc.layers.find(layer => layer.id === wall.layer)?.locked;
}

export function splitWall(doc: MapDocument, wall: MapBarrier, percent: number) {
  if (!editable(doc, wall) || wall.obstacle.kind !== 'WALL' || doc.elements.length >= mapLimits.elements ||
      !Number.isFinite(percent) || percent <= 0 || percent >= 100) return null;
  const { start, end } = wall.obstacle;
  const t = percent / 100;
  const corner = { x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t };
  if (Math.min(distance(start, corner), distance(corner, end)) < 1) return null;

  const first = { ...wall, obstacle: { ...wall.obstacle, end: corner } };
  const last = { ...wall, id: crypto.randomUUID(), obstacle: { ...wall.obstacle, start: corner } };
  return { document: { ...doc, elements: doc.elements.flatMap(e => e.id === wall.id ? [first, last] : [e]) }, ids: new Set([first.id, last.id]) };
}

export function mergedWall(doc: MapDocument, a: MapBarrier, b: MapBarrier): MapBarrier | null {
  if (a.id === b.id || !editable(doc, a) || !editable(doc, b) || a.obstacle.kind !== 'WALL' || b.obstacle.kind !== 'WALL') return null;
  for (const key of ['layer', 'roomId', 'wallRunId', 'partition', 'groupId', 'resourceId', 'elevation', 'thickness', 'finish'] as const) {
    if (a[key] !== b[key]) return null;
  }
  if (Boolean(a.gmOnly) !== Boolean(b.gmOnly) || JSON.stringify(a.properties ?? []) !== JSON.stringify(b.properties ?? [])) return null;
  for (const key of ['visibility', 'blocksMovement', 'blocksVision'] as const) if (a.obstacle[key] !== b.obstacle[key]) return null;

  const touchesJoint = (wall: MapBarrier, joint: MapPoint) => {
    const { start, end } = wall.obstacle, length = distance(start, end);
    const dx = (end.x - start.x) / length, dy = (end.y - start.y) / length;
    const px = joint.x - start.x, py = joint.y - start.y;
    const along = px * dx + py * dy;
    return along >= -.001 && along <= length + .001 && Math.abs(px * dy - py * dx) < .001;
  };
  for (const side of ['start', 'end'] as const) {
    const join = a.obstacle[side], outerA = a.obstacle[side === 'start' ? 'end' : 'start'];
    const otherSide = distance(join, b.obstacle.start) < .001 ? 'start' : distance(join, b.obstacle.end) < .001 ? 'end' : null;
    if (!otherSide) continue;
    const outerB = b.obstacle[otherSide === 'start' ? 'end' : 'start'];
    const ax = outerA.x - join.x, ay = outerA.y - join.y, bx = outerB.x - join.x, by = outerB.y - join.y;
    if (ax * bx + ay * by >= 0 || Math.abs(ax * by - ay * bx) > .003 * Math.min(Math.hypot(ax, ay), Math.hypot(bx, by))) return null;
    if (doc.elements.some(e => e.kind === 'BARRIER' && e !== a && e !== b &&
      touchesJoint(e, join))) return null;
    return { ...a, obstacle: { ...a.obstacle, [side]: outerB } };
  }
  return null;
}

type OpeningOptions = Pick<MapBarrier['obstacle'], 'blocksMovement' | 'blocksVision' | 'visibility' | 'doorState'>;
export function replaceOpening(doc: MapDocument, item: MapBarrier, target: 'WINDOW' | 'DOOR', options: OpeningOptions) {
  if (!editable(doc, item) || item.obstacle.kind === 'WALL' || item.obstacle.kind === target) return doc;
  const finish = item.finish && mapFinishesFor(mapBarrierFinishAsset(target)).includes(item.finish) ? item.finish : undefined;
  const next = { ...item, finish, obstacle: { ...item.obstacle, ...options, kind: target,
    doorState: target === 'WINDOW' ? null : options.doorState ?? 'CLOSED' } };
  return { ...doc, elements: doc.elements.map(e => e.id === item.id ? next : e) };
}
