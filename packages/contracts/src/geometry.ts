import { z } from 'zod';
import { dndVisionProfileSchema } from '@nri/contracts/dnd';

export const sceneGeometryScale = 1000;
const maxCoordinate = 16384;
const coordinate = z.number().min(0).max(maxCoordinate);
const pointSchema = z.strictObject({ x: coordinate, y: coordinate });
export const obstacleKindSchema = z.enum(['WALL', 'DOOR', 'WINDOW']);
export const doorStateSchema = z.enum(['OPEN', 'CLOSED', 'LOCKED']);
export const obstacleVisibilitySchema = z.enum(['STANDARD', 'SECRET']);

const obstacleFields = {
  start: pointSchema,
  end: pointSchema,
  kind: obstacleKindSchema,
  doorState: doorStateSchema.nullable(),
  visibility: obstacleVisibilitySchema,
  blocksMovement: z.boolean(),
  blocksVision: z.boolean(),
};

export type ScenePoint = z.infer<typeof pointSchema>;
export type SceneSegment = { start: ScenePoint; end: ScenePoint };
export type ObstacleFields = z.infer<z.ZodObject<typeof obstacleFields>>;
export type SceneObstacle = ObstacleFields & { id: string; campaignId: string; sceneId: string; version: number };
export type GeometryHistoryState = { canUndo: boolean; canRedo: boolean; stale: boolean };
export type SceneGeometry = { campaignId: string; sceneId: string; revision: number; obstacleMovementEnabled: boolean;
  tacticalVisibilityEnabled: boolean; backgroundMapPublic: boolean; obstacles: SceneObstacle[];
  history?: GeometryHistoryState; lighting?: SceneLighting; linkedSight?: LinkedSceneSight[] };
export type GeometryInvalidation = Pick<SceneGeometry, 'campaignId' | 'sceneId'>;

const ticks = ({ x, y }: ScenePoint): ScenePoint => ({ x: Math.round(x * sceneGeometryScale), y: Math.round(y * sceneGeometryScale) });
const samePoint = (a: ScenePoint, b: ScenePoint) => a.x === b.x && a.y === b.y;
const validPoint = ({ x, y }: ScenePoint) => Number.isFinite(x) && Number.isFinite(y) &&
  x >= 0 && y >= 0 && x <= maxCoordinate && y <= maxCoordinate;
export const isDegenerateSegment = ({ start, end }: SceneSegment) => samePoint(ticks(start), ticks(end));
export const segmentFitsScene = ({ start, end }: SceneSegment, width: number, height: number) =>
  [start, end].every((point) => validPoint(point) && point.x <= width && point.y <= height);

function validObstacle(fields: ObstacleFields) {
  return !isDegenerateSegment(fields) && (fields.kind === 'DOOR') === (fields.doorState !== null);
}

export const normalizeScenePoint = (point: ScenePoint) => {
  const { x, y } = ticks(point);
  return { x: x / sceneGeometryScale, y: y / sceneGeometryScale };
};
const normalizeObstacle = <T extends ObstacleFields>(value: T): T =>
  ({ ...value, start: normalizeScenePoint(value.start), end: normalizeScenePoint(value.end) });
const expectedVersion = z.number().int().positive().max(2147483647);
const expectedRevision = z.number().int().min(0).max(2147483647);
export const createObstacleSchema = z.strictObject(obstacleFields).refine(validObstacle).transform(normalizeObstacle);
export const createObstacleCommandSchema = z.strictObject({ ...obstacleFields, expectedRevision: expectedRevision.optional() })
  .refine(validObstacle).transform(normalizeObstacle);
export const updateObstacleSchema = z.strictObject({ ...obstacleFields, expectedVersion,
  expectedRevision: expectedRevision.optional(),
}).refine(validObstacle).transform(normalizeObstacle);
export const deleteObstacleSchema = z.strictObject({ expectedVersion, expectedRevision: expectedRevision.optional() });
export const cutWallOpeningSchema = z.strictObject({
  expectedVersion, expectedRevision: expectedRevision.optional(),
  kind: obstacleKindSchema.extract(['DOOR', 'WINDOW']),
  from: z.number().min(0).max(1),
  to: z.number().min(0).max(1),
}).refine(({ from, to }) => from !== to);
export const geometryHistorySchema = z.strictObject({ expectedRevision, direction: z.enum(['undo', 'redo']) });
const displacement = z.number().min(-maxCoordinate).max(maxCoordinate);
export const moveWallGroupSchema = z.strictObject({ expectedRevision, expectedVersion,
  offset: z.strictObject({ x: displacement, y: displacement }).transform(normalizeScenePoint),
}).refine(({ offset }) => offset.x !== 0 || offset.y !== 0);
export const updateMovementPolicySchema = z.strictObject({
  enabled: z.boolean(),
  expectedRevision: z.number().int().min(0).max(2147483647),
});
export const updateVisibilityPolicySchema = z.strictObject({
  enabled: z.boolean(),
  backgroundMapPublic: z.boolean(),
  expectedRevision: z.number().int().min(0).max(2147483647),
});

export const staticSceneLightSchema = z.strictObject({
  id: z.uuid(),
  position: pointSchema,
  radius: z.number().int().min(16).max(2048),
  tint: z.string().regex(/^#[0-9a-f]{6}$/i),
  intensity: z.number().finite().min(0.1).max(1),
  enabled: z.boolean().optional(),
});
export const sceneLightSchema = staticSceneLightSchema.extend({
  brightRadius: z.int().min(0).max(2048).optional(),
  cone: z.strictObject({ heading: z.number().min(0).lt(360), spread: z.number().min(5).max(180) }).optional(),
  tokenId: z.uuid().optional(),
}).refine((light) => light.brightRadius === undefined || light.brightRadius <= light.radius,
  { path: ['brightRadius'], message: 'Bright light cannot extend beyond the outer radius.' });
export type SceneLight = z.infer<typeof sceneLightSchema>;
export const sceneAmbientSchema = z.enum(['DAY', 'TWILIGHT', 'NIGHT']);
const visionZone = z.strictObject({
  id: z.uuid(), position: pointSchema, radius: z.int().min(16).max(2048),
  effect: z.enum(['DARKNESS', 'MAGICAL_DARKNESS', 'LIGHT_OBSCUREMENT', 'HEAVY_OBSCUREMENT']),
});
const fogArea = z.strictObject({ id: z.uuid(), position: pointSchema, width: z.int().min(16).max(4096),
  height: z.int().min(16).max(4096), effect: z.enum(['REVEAL_EXPLORED', 'HIDE']) });
const sceneVisionSchema = z.strictObject({
  enabled: z.boolean(),
  shareParty: z.boolean().optional(),
  feetPerCell: z.number().min(0.1).max(1000).optional(),
  profiles: z.array(z.strictObject({ tokenId: z.uuid(), profile: dndVisionProfileSchema,
    normalRangeCells: z.number().min(0).max(64).optional() })).max(64)
    .refine((entries) => new Set(entries.map(({ tokenId }) => tokenId)).size === entries.length).optional(),
  zones: z.array(visionZone).max(16)
    .refine((entries) => new Set(entries.map(({ id }) => id)).size === entries.length).optional(),
  fogAreas: z.array(fogArea).max(32)
    .refine((entries) => new Set(entries.map(({ id }) => id)).size === entries.length).optional(),
  lightBlocking: z.array(z.strictObject({ obstacleId: z.uuid(), blocksLight: z.boolean() })).max(64)
    .refine((entries) => new Set(entries.map(({ obstacleId }) => obstacleId)).size === entries.length).optional(),
});
export type SceneVision = z.infer<typeof sceneVisionSchema>;
export type LinkedSceneSight = {
  tokenId: string;
  profile: z.infer<typeof dndVisionProfileSchema>;
  normalRangeCells: number;
  speedFt: number;
  size: 'tiny' | 'small' | 'medium' | null;
};
export const sceneLightingSchema = z.strictObject({
  ambient: sceneAmbientSchema,
  ambientLevel: z.number().min(0).max(1).optional(),
  lights: z.array(sceneLightSchema).max(16).refine((lights) => new Set(lights.map(({ id }) => id)).size === lights.length),
  vision: sceneVisionSchema.optional(),
});
export const updateSceneLightingSchema = z.strictObject({
  lighting: sceneLightingSchema,
  expectedRevision: z.number().int().min(0).max(2147483647),
});
export type SceneLighting = z.infer<typeof sceneLightingSchema>;
export type SceneLightingView = { lighting: SceneLighting; revision: number };

export function segmentBounds({ start, end }: SceneSegment) {
  return { minX: Math.min(start.x, end.x), maxX: Math.max(start.x, end.x), minY: Math.min(start.y, end.y), maxY: Math.max(start.y, end.y) };
}

export function pointAlongSegment({ start, end }: SceneSegment, fraction: number): ScenePoint {
  return { x: start.x + (end.x - start.x) * fraction, y: start.y + (end.y - start.y) * fraction };
}

export function projectOntoSegment(point: ScenePoint, segment: SceneSegment) {
  const { start, end } = segment;
  const dx = end.x - start.x, dy = end.y - start.y;
  const squaredLength = dx * dx + dy * dy;
  const fraction = Math.max(0, Math.min(1, squaredLength ? ((point.x - start.x) * dx + (point.y - start.y) * dy) / squaredLength : 0));
  return { fraction, point: pointAlongSegment(segment, fraction) };
}

export const obstacleEndpoints = ['start', 'end'] as const;
export const sameScenePoint = (a: ScenePoint, b: ScenePoint) => samePoint(ticks(a), ticks(b));

export function openingWallConnections(opening: SceneObstacle, obstacles: readonly SceneObstacle[]) {
  const connections = obstacleEndpoints.map(endpoint => {
    const point = opening[endpoint];
    const matches = obstacles.filter(other => other.id !== opening.id && obstacleEndpoints.some(end => sameScenePoint(other[end], point)));
    if (!matches.length) return null;
    const [wall] = matches;
    if (matches.length !== 1 || !wall || wall.kind !== 'WALL') return false;
    const joint = sameScenePoint(wall.start, point) ? 'start' : 'end';
    const outer = wall[joint === 'start' ? 'end' : 'start'];
    const opposite = opening[endpoint === 'start' ? 'end' : 'start'];
    const dx = opposite.x - point.x, dy = opposite.y - point.y;
    const ox = outer.x - point.x, oy = outer.y - point.y;
    const tolerance = 0.002 * (Math.hypot(dx, dy) + Math.hypot(ox, oy));
    if (dx * ox + dy * oy >= 0 || Math.abs(dx * oy - dy * ox) > tolerance) return false;
    return { endpoint, joint, outer, wall };
  });
  const [start, end] = connections;
  if (start === false || end === false || (start && end && start.wall.id === end.wall.id)) return null;
  return { start: start || null, end: end || null };
}

export function reshapeConnectedOpening(opening: SceneObstacle, next: SceneSegment, obstacles: readonly SceneObstacle[]) {
  const connections = openingWallConnections(opening, obstacles);
  if (!connections) return null;
  if (!connections.start && !connections.end) return { segment: next, walls: [] };
  const bounds = { start: connections.start?.outer ?? opening.start, end: connections.end?.outer ?? opening.end };
  const start = projectOntoSegment(next.start, bounds), end = projectOntoSegment(next.end, bounds);
  if (start.fraction >= end.fraction) return null;
  const segment = { start: normalizeScenePoint(start.point), end: normalizeScenePoint(end.point) };
  if (isDegenerateSegment(segment)) return null;
  const walls = [];
  for (const endpoint of obstacleEndpoints) {
    const connection = connections[endpoint];
    if (!connection) {
      if (!sameScenePoint(segment[endpoint], opening[endpoint])) return null;
      continue;
    }
    const adjusted = { start: connection.wall.start, end: connection.wall.end, [connection.joint]: segment[endpoint] };
    if (isDegenerateSegment(adjusted)) return null;
    if (!sameScenePoint(segment[endpoint], opening[endpoint])) walls.push({ wall: connection.wall, segment: adjusted });
  }
  return { segment, walls };
}

export function splitWallOpening(wall: SceneSegment, from: number, to: number) {
  const start = normalizeScenePoint(pointAlongSegment(wall, Math.min(from, to)));
  const end = normalizeScenePoint(pointAlongSegment(wall, Math.max(from, to)));
  const opening = { start, end };
  if (isDegenerateSegment(opening)) return null;
  return { opening, remaining: [{ start: wall.start, end: start }, { start: end, end: wall.end }]
    .filter(segment => !isDegenerateSegment(segment)) };
}

const cross = (a: ScenePoint, b: ScenePoint, c: ScenePoint) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
function onSegment(point: ScenePoint, segment: SceneSegment) {
  const box = segmentBounds(segment);
  return point.x >= box.minX && point.x <= box.maxX && point.y >= box.minY && point.y <= box.maxY;
}

function quantize(segment: SceneSegment): SceneSegment | null {
  if (!validPoint(segment.start) || !validPoint(segment.end)) return null;
  const start = ticks(segment.start);
  const end = ticks(segment.end);
  return samePoint(start, end) ? null : { start, end };
}

export function pointOnSegment(point: ScenePoint, segment: SceneSegment) {
  const line = quantize(segment);
  if (!line || !validPoint(point)) return false;
  const q = ticks(point);
  return cross(line.start, line.end, q) === 0 && onSegment(q, line);
}

/** Closed segments intersect at crossings, endpoints and collinear overlaps. Invalid or degenerate input does not intersect. */
export function segmentsIntersect(a: SceneSegment, b: SceneSegment) {
  const first = quantize(a);
  const second = quantize(b);
  if (!first || !second) return false;
  const c1 = cross(first.start, first.end, second.start);
  const c2 = cross(first.start, first.end, second.end);
  const c3 = cross(second.start, second.end, first.start);
  const c4 = cross(second.start, second.end, first.end);
  if (c1 === 0 && onSegment(second.start, first) || c2 === 0 && onSegment(second.end, first)
    || c3 === 0 && onSegment(first.start, second) || c4 === 0 && onSegment(first.end, second)) return true;
  return c1 !== 0 && c2 !== 0 && c3 !== 0 && c4 !== 0 && (c1 > 0) !== (c2 > 0) && (c3 > 0) !== (c4 > 0);
}

export type MovedWallSegment = SceneSegment & { id: string; kind: ObstacleFields['kind'] };
export const maxWallGroupSegments = 64;

export function planWallGroupMove(wall: SceneObstacle, obstacles: readonly SceneObstacle[], offset: ScenePoint, width: number, height: number):
  { kind: 'standalone' | 'junction' | 'bounds' } | { kind: 'ready'; segments: MovedWallSegment[] } {
  const key = (point: ScenePoint) => { const { x, y } = ticks(point); return `${x}:${y}`; };
  const joints = new Map<string, SceneObstacle[]>();
  for (const obstacle of obstacles) for (const endpoint of obstacleEndpoints) {
    const node = key(obstacle[endpoint]);
    const neighbors = joints.get(node);
    if (neighbors) neighbors.push(obstacle);
    else joints.set(node, [obstacle]);
  }
  const linked = [wall];
  const included = new Set([wall.id]);
  for (const obstacle of linked) for (const endpoint of obstacleEndpoints) {
    for (const neighbor of joints.get(key(obstacle[endpoint])) ?? []) {
      if (included.has(neighbor.id)) continue;
      linked.push(neighbor);
      included.add(neighbor.id);
      if (linked.length > maxWallGroupSegments) return { kind: 'junction' };
    }
  }
  if (linked.every(obstacle => obstacle.kind === 'WALL')) return { kind: 'standalone' };
  const dx = wall.end.x - wall.start.x, dy = wall.end.y - wall.start.y;
  const length = Math.hypot(dx, dy);
  for (const obstacle of linked) for (const endpoint of obstacleEndpoints) {
    const joint = obstacle[endpoint];
    if (Math.abs(cross(wall.start, wall.end, joint)) > 0.002 * length) return { kind: 'junction' };
    const neighbors = joints.get(key(joint)) ?? [];
    if (neighbors.length > 2) return { kind: 'junction' };
    if (neighbors.length === 2) {
      const direction = (segment: SceneSegment) => {
        const outer = sameScenePoint(segment.start, joint) ? segment.end : segment.start;
        return (outer.x - joint.x) * dx + (outer.y - joint.y) * dy;
      };
      if (direction(neighbors[0]!) * direction(neighbors[1]!) >= 0) return { kind: 'junction' };
    }
  }
  const translate = (point: ScenePoint) => normalizeScenePoint({ x: point.x + offset.x, y: point.y + offset.y });
  const segments = linked.map(({ id, kind, start, end }) => ({ id, kind, start: translate(start), end: translate(end) }));
  if (segments.some(segment => !segmentFitsScene(segment, width, height))) return { kind: 'bounds' };
  const others = obstacles.filter(other => !included.has(other.id));
  if (others.some(other => linked.some(segment => segmentsIntersect(other, segment)) || segments.some(segment => segmentsIntersect(other, segment)))) {
    return { kind: 'junction' };
  }
  return { kind: 'ready', segments };
}
