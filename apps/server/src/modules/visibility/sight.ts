import { pointOnSegment, segmentBounds, segmentsIntersect, type ScenePoint, type SceneSegment } from '@nri/contracts/geometry';
import { affectsVision, type VisionBlocker } from '../geometry/lineOfSight.js';

type VisionSource = { origin: ScenePoint; radius: number };
type Bounds = ReturnType<typeof segmentBounds>;
type Footprint = { center: ScenePoint; width: number; height: number; rotation: number };

function turn(a: ScenePoint, b: ScenePoint, c: ScenePoint) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function convexHull(points: ScenePoint[]) {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const chain = (ordered: ScenePoint[]) => {
    const result: ScenePoint[] = [];
    for (const point of ordered) {
      while (result.length >= 2 && turn(result.at(-2)!, result.at(-1)!, point) <= 0) result.pop();
      result.push(point);
    }
    return result.slice(0, -1);
  };
  return [...chain(sorted), ...chain(sorted.reverse())];
}

export function footprintCorners({ center, width, height, rotation }: Footprint) {
  const angle = (rotation % 360) * Math.PI / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [
    { x: -width / 2, y: -height / 2 }, { x: width / 2, y: -height / 2 },
    { x: width / 2, y: height / 2 }, { x: -width / 2, y: height / 2 },
  ].map(({ x, y }) => ({ x: center.x + x * cos - y * sin, y: center.y + x * sin + y * cos }));
}

function boundsOverlap(a: Bounds, b: Bounds) {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

export function createSceneSight(scene: { width: number; height: number }, sources: VisionSource[], obstacles: VisionBlocker[]) {
  const inside = (point: ScenePoint) => Number.isFinite(point.x) && Number.isFinite(point.y) &&
    point.x >= 0 && point.x <= scene.width && point.y >= 0 && point.y <= scene.height;
  const blockers = obstacles.filter(affectsVision).map((segment) => ({ segment, bounds: segmentBounds(segment) }));
  const visibleSources = sources.filter(({ origin, radius }) => inside(origin) && Number.isFinite(radius) && radius > 0 &&
    !blockers.some(({ segment }) => pointOnSegment(origin, segment)));
  const inRange = (point: ScenePoint, { origin, radius }: VisionSource) => inside(point) &&
    (point.x - origin.x) ** 2 + (point.y - origin.y) ** 2 <= radius ** 2;
  const blocked = (path: SceneSegment) => {
    const bounds = segmentBounds(path);
    return blockers.some(({ segment, bounds: blocker }) => boundsOverlap(bounds, blocker) && segmentsIntersect(path, segment));
  };

  return {
    hasSightSource: visibleSources.length > 0,
    canSeePoint(point: ScenePoint) {
      return visibleSources.some((source) => inRange(point, source) && !blocked({ start: source.origin, end: point }));
    },
    canSeeFootprint(points: ScenePoint[]) {
      // One source must see the whole entity. Its rays fill the convex hull of the eye and the footprint.
      // Corner-only checks can miss a short wall entirely inside that hull.
      return visibleSources.some((source) => {
        if (!points.every((point) => inRange(point, source))) return false;
        const hull = convexHull([source.origin, ...points]);
        const edges = hull.map((start, index) => ({ start, end: hull[(index + 1) % hull.length]! }));
        const encloses = (point: ScenePoint) => edges.every((edge) => turn(edge.start, edge.end, point) >= 0);
        const xs = hull.map(({ x }) => x);
        const ys = hull.map(({ y }) => y);
        const bounds = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
        return !blockers.some(({ segment, bounds: blocker }) => boundsOverlap(bounds, blocker) &&
          (encloses(segment.start) || encloses(segment.end) || edges.some((edge) => segmentsIntersect(edge, segment))));
      });
    },
  };
}
