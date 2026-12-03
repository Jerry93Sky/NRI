import type { ScenePoint, SceneSegment } from '@nri/contracts/geometry';
import { segmentBounds } from '@nri/contracts/geometry';

export type VisionBlocker = SceneSegment & {
  id: string;
  kind: 'WALL' | 'WINDOW' | 'DOOR';
  doorState: 'OPEN' | 'CLOSED' | 'LOCKED' | null;
  visibility: 'STANDARD' | 'SECRET';
  blocksVision: boolean;
};

export type VisionPolygon = ScenePoint[];

const fullCircle = Math.PI * 2;
const angularEpsilon = 1e-7;
const circleDivisions = 64;
const geometryEpsilon = 1e-8;

function normalizedAngle(value: number) {
  const angle = value % fullCircle;
  return angle < 0 ? angle + fullCircle : angle;
}

function cross(ax: number, ay: number, bx: number, by: number) {
  return ax * by - ay * bx;
}

export function affectsVision(blocker: VisionBlocker) {
  if (!blocker.blocksVision) return false;
  return blocker.kind !== 'DOOR' || blocker.doorState !== 'OPEN';
}

function sceneBoundary(width: number, height: number): VisionBlocker[] {
  return [
    { id: 'scene:top', start: { x: 0, y: 0 }, end: { x: width, y: 0 }, kind: 'WALL', doorState: null, visibility: 'STANDARD', blocksVision: true },
    { id: 'scene:right', start: { x: width, y: 0 }, end: { x: width, y: height }, kind: 'WALL', doorState: null, visibility: 'STANDARD', blocksVision: true },
    { id: 'scene:bottom', start: { x: width, y: height }, end: { x: 0, y: height }, kind: 'WALL', doorState: null, visibility: 'STANDARD', blocksVision: true },
    { id: 'scene:left', start: { x: 0, y: height }, end: { x: 0, y: 0 }, kind: 'WALL', doorState: null, visibility: 'STANDARD', blocksVision: true },
  ];
}

function rayDistance(origin: ScenePoint, direction: ScenePoint, segment: SceneSegment) {
  const sx = segment.end.x - segment.start.x;
  const sy = segment.end.y - segment.start.y;
  const ax = segment.start.x - origin.x;
  const ay = segment.start.y - origin.y;
  const denominator = cross(direction.x, direction.y, sx, sy);
  if (Math.abs(denominator) <= geometryEpsilon) return null;
  const distance = cross(ax, ay, sx, sy) / denominator;
  const along = cross(ax, ay, direction.x, direction.y) / denominator;
  if (distance < -geometryEpsilon || along < -geometryEpsilon || along > 1 + geometryEpsilon) return null;
  return Math.max(0, distance);
}

function rayPoint(origin: ScenePoint, angle: number, radius: number, blockers: VisionBlocker[]): ScenePoint {
  const direction = { x: Math.cos(angle), y: Math.sin(angle) };
  let distance = radius;
  for (const blocker of blockers) {
    const hit = rayDistance(origin, direction, blocker);
    if (hit !== null && hit < distance) distance = hit;
  }
  return { x: origin.x + direction.x * distance, y: origin.y + direction.y * distance };
}

/**
 * Creates a deterministic radial visibility polygon. Blocker endpoints are visited on both sides
 * and at the exact angle so narrow openings survive the sweep. The boundary clips vision to the
 * scene; an open door and a segment with blocksVision=false do not occlude.
 */
export function calculateVisionPolygon(input: {
  origin: ScenePoint;
  radius: number;
  sceneWidth: number;
  sceneHeight: number;
  blockers: VisionBlocker[];
}): VisionPolygon {
  const { origin, radius, sceneWidth, sceneHeight } = input;
  if (!Number.isFinite(radius) || radius <= 0 || !Number.isFinite(sceneWidth) || !Number.isFinite(sceneHeight) ||
      sceneWidth <= 0 || sceneHeight <= 0 || origin.x < 0 || origin.y < 0 || origin.x > sceneWidth || origin.y > sceneHeight) return [];

  const circleBounds = { minX: origin.x - radius, maxX: origin.x + radius, minY: origin.y - radius, maxY: origin.y + radius };
  const nearby = [...input.blockers.filter(affectsVision), ...sceneBoundary(sceneWidth, sceneHeight)]
    .filter((blocker) => {
      const bounds = segmentBounds(blocker);
      return bounds.maxX >= circleBounds.minX && bounds.minX <= circleBounds.maxX &&
        bounds.maxY >= circleBounds.minY && bounds.minY <= circleBounds.maxY;
    })
    .sort((left, right) => left.id.localeCompare(right.id));

  const angles = new Set<number>();
  for (let index = 0; index < circleDivisions; index++) angles.add(normalizedAngle(index * fullCircle / circleDivisions));
  for (const blocker of nearby) {
    for (const point of [blocker.start, blocker.end]) {
      if (Math.hypot(point.x - origin.x, point.y - origin.y) > radius + geometryEpsilon) continue;
      const angle = normalizedAngle(Math.atan2(point.y - origin.y, point.x - origin.x));
      angles.add(normalizedAngle(angle - angularEpsilon));
      angles.add(angle);
      angles.add(normalizedAngle(angle + angularEpsilon));
    }
  }

  return [...angles].sort((a, b) => a - b).map((angle) => rayPoint(origin, angle, radius, nearby));
}

/** Points on the polygon boundary count as visible. */
export function pointInVisionPolygon(point: ScenePoint, polygon: VisionPolygon) {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
    const a = polygon[previous]!;
    const b = polygon[index]!;
    const crossProduct = cross(point.x - a.x, point.y - a.y, b.x - a.x, b.y - a.y);
    if (Math.abs(crossProduct) <= geometryEpsilon &&
        point.x >= Math.min(a.x, b.x) - geometryEpsilon && point.x <= Math.max(a.x, b.x) + geometryEpsilon &&
        point.y >= Math.min(a.y, b.y) - geometryEpsilon && point.y <= Math.max(a.y, b.y) + geometryEpsilon) return true;
    const crosses = (a.y > point.y) !== (b.y > point.y) &&
      point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x;
    if (crosses) inside = !inside;
  }
  return inside;
}

export function pointVisibleFromAny(point: ScenePoint, polygons: VisionPolygon[]) {
  return polygons.some((polygon) => pointInVisionPolygon(point, polygon));
}
