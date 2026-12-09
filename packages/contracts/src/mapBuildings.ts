import { z } from 'zod';

const point = z.strictObject({ x: z.number().min(0).max(4096), y: z.number().min(0).max(4096) });
const polygon = z.array(point).min(3).max(32);
const id = z.uuid();
export const roofProfiles = ['FLAT', 'SHED', 'GABLE', 'HIP'] as const;
export const buildingRoofSchema = z.strictObject({
  id, profile: z.enum(roofProfiles), rise: z.number().min(8).max(224),
  overhang: z.number().min(0).max(48), material: z.enum(['slate', 'terracotta', 'shingle']), visible: z.boolean(),
});
export const buildingFloorSchema = z.strictObject({
  id, name: z.string().trim().min(1).max(56), height: z.number().min(24).max(256),
  contour: polygon, surfaceId: id, ceiling: z.boolean(),
});
export const stairConnectionSchema = z.strictObject({
  id, fromLevelId: id, toLevelId: id, from: point, to: point,
  radius: z.number().min(8).max(128), direction: z.enum(['BOTH', 'UP', 'DOWN']), open: z.boolean(),
});
export const mapBuildingSchema = z.strictObject({
  id, name: z.string().trim().min(1).max(56), floors: z.array(buildingFloorSchema).min(1).max(6),
  stairs: z.array(stairConnectionSchema).max(20), roof: buildingRoofSchema.optional(),
});
export type MapBuilding = z.infer<typeof mapBuildingSchema>;
export type BuildingFloor = z.infer<typeof buildingFloorSchema>;
export type BuildingRoof = z.infer<typeof buildingRoofSchema>;
export type StairConnection = z.infer<typeof stairConnectionSchema>;
type Point = z.infer<typeof point>;

const cross = (a: Point, b: Point, p: Point) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
function onSegment(p: Point, a: Point, b: Point) {
  return Math.abs(cross(a, b, p)) < .003 && p.x >= Math.min(a.x, b.x) - .003 &&
    p.x <= Math.max(a.x, b.x) + .003 && p.y >= Math.min(a.y, b.y) - .003 && p.y <= Math.max(a.y, b.y) + .003;
}
export function buildingContains(contour: readonly Point[], p: Point) {
  let inside = false;
  for (let i = 0, j = contour.length - 1; i < contour.length; j = i++) {
    const a = contour[i]!, b = contour[j]!;
    if (onSegment(p, a, b)) return true;
    if ((a.y > p.y) !== (b.y > p.y) && p.x < a.x + (b.x - a.x) * (p.y - a.y) / (b.y - a.y)) inside = !inside;
  }
  return inside;
}

export function buildingContainsGeometry(contour: readonly Point[], points: readonly Point[]) {
  return points.every((a, i) => {
    const b = points[(i + 1) % points.length]!;
    if (!buildingContains(contour, a) || !buildingContains(contour, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })) return false;
    return contour.every((start, j) => {
      const end = contour[(j + 1) % contour.length]!;
      return cross(a, b, start) * cross(a, b, end) >= 0 || cross(start, end, a) * cross(start, end, b) >= 0;
    });
  });
}

export function buildingWallsCross(a: { start: Point; end: Point }, b: { start: Point; end: Point }) {
  const x = cross(a.start, a.end, b.start), y = cross(a.start, a.end, b.end);
  const u = cross(b.start, b.end, a.start), v = cross(b.start, b.end, a.end);
  if (x * y < -.00001 && u * v < -.00001) return true;
  if (Math.max(Math.abs(x), Math.abs(y), Math.abs(u), Math.abs(v)) > .003) return false;
  const axis = Math.abs(a.start.x - a.end.x) > Math.abs(a.start.y - a.end.y) ? 'x' : 'y';
  return Math.min(Math.max(a.start[axis], a.end[axis]), Math.max(b.start[axis], b.end[axis])) -
    Math.max(Math.min(a.start[axis], a.end[axis]), Math.min(b.start[axis], b.end[axis])) > .003;
}

export function rectangularRoof(contour: readonly Point[]) {
  if (contour.length !== 4) return undefined;
  const left = Math.min(...contour.map(p => p.x)), right = Math.max(...contour.map(p => p.x));
  const top = Math.min(...contour.map(p => p.y)), bottom = Math.max(...contour.map(p => p.y));
  if (left === right || top === bottom || !contour.every(p => [left, right].includes(p.x) && [top, bottom].includes(p.y))) return undefined;
  return { left, right, top, bottom };
}

export function unlinkedFloors(building: MapBuilding) {
  const reachable = new Set([building.floors[0]!.id]);
  for (let i = 1; i < building.floors.length; i++) {
    for (const link of building.stairs) {
      if (reachable.has(link.fromLevelId)) reachable.add(link.toLevelId);
      if (reachable.has(link.toLevelId)) reachable.add(link.fromLevelId);
    }
  }
  return building.floors.filter(floor => !reachable.has(floor.id));
}

export function floorRootId(building: MapBuilding, floorId: string) {
  return floorId === building.floors[0]?.id ? undefined : floorId;
}
