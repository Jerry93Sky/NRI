import { normalizeScenePoint, type ScenePoint, type SceneSegment } from '@nri/contracts/geometry';
import type { PlayerDoor } from '@nri/contracts/player-doors';
import { createSceneSight } from '../visibility/sight.js';
import type { VisionBlocker } from './lineOfSight.js';

type DoorScene = { width: number; height: number; gridSize: number };
type DoorSource = { id: string; x: number; y: number; visionRadius: number };

function nearestPoint(point: ScenePoint, { start, end }: SceneSegment) {
  const x = end.x - start.x;
  const y = end.y - start.y;
  const position = ((point.x - start.x) * x + (point.y - start.y) * y) / (x * x + y * y);
  const t = Math.max(0, Math.min(1, position));
  return normalizeScenePoint({ x: start.x + t * x, y: start.y + t * y });
}

function directionFrom(x: number, y: number): PlayerDoor['direction'] {
  if (x === 0 && y === 0) return 'HERE';
  return Math.abs(x) >= Math.abs(y) ? (x > 0 ? 'EAST' : 'WEST') : (y > 0 ? 'SOUTH' : 'NORTH');
}

export function reachableDoor(scene: DoorScene, door: VisionBlocker, sources: DoorSource[], blockers: VisionBlocker[]) {
  if (door.kind !== 'DOOR' || door.visibility !== 'STANDARD' || !door.doorState) return null;
  const nearby = sources.flatMap((source) => {
    const origin = { x: source.x * scene.gridSize, y: source.y * scene.gridSize };
    const radius = Math.min(1, source.visionRadius) * scene.gridSize;
    const target = nearestPoint(origin, door);
    const x = target.x - origin.x;
    const y = target.y - origin.y;
    const distance = Math.hypot(x, y);
    if (radius <= 0 || !Number.isFinite(distance) || distance > radius) return [];
    return [{ tokenId: source.id, direction: directionFrom(x, y), origin, radius, target, distance }];
  });
  if (!nearby.length) return null;
  const otherBlockers = blockers.filter(({ id }) => id !== door.id);
  nearby.sort((a, b) => a.distance - b.distance || a.tokenId.localeCompare(b.tokenId));
  const visible = nearby.find(({ origin, radius, target }) =>
    createSceneSight(scene, [{ origin, radius }], otherBlockers).canSeePoint(target));
  return visible ? { tokenId: visible.tokenId, direction: visible.direction, distance: visible.distance } : null;
}
