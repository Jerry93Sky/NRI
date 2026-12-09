import { buildingContains, mapProjectPoint, type MapPoint, type MapProjection } from '@nri/contracts/map-studio';
import type { PublicSceneObject } from '@nri/contracts';

type Footprint = Pick<PublicSceneObject, 'x' | 'y' | 'width' | 'height' | 'rotation'>;

function localPoint(item: Footprint, point: MapPoint) {
  const theta = -item.rotation * Math.PI / 180;
  const dx = point.x - item.x - item.width / 2, dy = point.y - item.y - item.height / 2;
  return { x: dx * Math.cos(theta) - dy * Math.sin(theta), y: dx * Math.sin(theta) + dy * Math.cos(theta) };
}

export function occupiedRoofs(visibleObjects: PublicSceneObject[], focus: MapPoint[]) {
  return visibleObjects.filter(item => item.mapAppearance?.asset === 'roof' && focus.some(token => {
    const footprint = item.mapAppearance?.roof?.footprint;
    if (footprint) return buildingContains(footprint, token);
    const p = localPoint(item, token);
    return Math.abs(p.x) < item.width / 2 && Math.abs(p.y) < item.height / 2;
  }));
}

function belongsToFrontFace(wall: Footprint, roof: Footprint) {
  const angle = wall.rotation * Math.PI / 180;
  const center = { x: wall.x + wall.width / 2, y: wall.y + wall.height / 2 };
  const ends = [-1, 1].map(side => localPoint(roof, {
    x: center.x + side * wall.width / 2 * Math.cos(angle), y: center.y + side * wall.width / 2 * Math.sin(angle),
  }));
  const theta = roof.rotation * Math.PI / 180;
  const tolerance = Math.min(16, 7 + wall.height / 2, Math.min(roof.width, roof.height) / 5);
  // The viewing direction of the 2:1 projection points toward increasing world X+Y.
  for (const axis of ['x', 'y'] as const) {
    const alignment = axis === 'x' ? Math.cos(theta) + Math.sin(theta) : Math.cos(theta) - Math.sin(theta);
    if (Math.abs(alignment) < .001) continue;
    const along = axis === 'x' ? 'y' : 'x';
    const side = Math.sign(alignment) * (axis === 'x' ? roof.width : roof.height) / 2;
    const limit = (axis === 'x' ? roof.height : roof.width) / 2;
    if (ends.every(p => Math.abs(p[axis] - side) <= tolerance && Math.abs(p[along]) <= limit + tolerance)) return true;
  }
  return false;
}

export function decorationOpacity(item: PublicSceneObject, focus: MapPoint[], projection: MapProjection, inside: PublicSceneObject[]) {
  if (inside.includes(item)) return 0;
  if (projection === 'DIMETRIC' && item.mapAppearance?.asset === 'wall' && inside.some(roof => belongsToFrontFace(item, roof))) return .18;
  const center = { x: item.x + item.width / 2, y: item.y + item.height / 2 };
  const elevation = item.mapAppearance?.elevation ?? 0;
  if (projection !== 'DIMETRIC' || elevation < 16) return 1;
  for (const token of focus) {
    const p = mapProjectPoint(token, projection);
    const base = mapProjectPoint(center, projection);
    const reach = (item.width + item.height) / 2;
    if (p.y < base.y && p.y > base.y - elevation - reach / 4 && Math.abs(p.x - base.x) < reach * .64) return .28;
  }
  return 1;
}
