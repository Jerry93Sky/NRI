import { mapProjectPoint, type MapPoint, type MapProjection } from '@nri/contracts/map-studio';
import type { PublicSceneObject } from '@nri/contracts';

export function decorationOpacity(item: PublicSceneObject, focus: MapPoint[], projection: MapProjection) {
  const center = { x: item.x + item.width / 2, y: item.y + item.height / 2 };
  const roof = item.mapAppearance?.asset === 'roof';
  const elevation = item.mapAppearance?.elevation ?? 0;
  for (const token of focus) {
    const theta = -item.rotation * Math.PI / 180;
    const dx = token.x - center.x, dy = token.y - center.y;
    const inside = Math.abs(dx * Math.cos(theta) - dy * Math.sin(theta)) < item.width / 2 &&
      Math.abs(dx * Math.sin(theta) + dy * Math.cos(theta)) < item.height / 2;
    if (roof && inside) return 0;
    if (projection !== 'DIMETRIC' || elevation < 16) continue;
    const p = mapProjectPoint(token, projection);
    const base = mapProjectPoint(center, projection);
    const reach = (item.width + item.height) / 2;
    if (p.y < base.y && p.y > base.y - elevation - reach / 4 && Math.abs(p.x - base.x) < reach * .64) return .28;
  }
  return 1;
}
