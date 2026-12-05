import { describe, expect, it } from 'vitest';
import { createObstacleSchema, isDegenerateSegment, planWallGroupMove, pointOnSegment, projectOntoSegment, segmentBounds, segmentFitsScene, segmentsIntersect,
  splitWallOpening, updateVisibilityPolicySchema, type SceneObstacle } from '@nri/contracts/geometry';

const line = (x1: number, y1: number, x2: number, y2: number) => ({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 } });
const wall = { ...line(0, 1, 40, 10), kind: 'WALL', doorState: null, visibility: 'STANDARD', blocksVision: true, blocksMovement: true };

describe('scene geometry', () => {
  it('moves a straight diagonal chain with reversed segments and rejects crossings and scene edges', () => {
    const segment = (id: string, kind: SceneObstacle['kind'], x1: number, x2: number): SceneObstacle =>
      ({ ...line(x1, x1, x2, x2), id, sceneId: 'scene', campaignId: 'campaign', version: 1, kind,
        doorState: kind === 'DOOR' ? 'OPEN' : null, visibility: 'SECRET', blocksMovement: true, blocksVision: kind !== 'WINDOW' });
    const first = segment('wall', 'WALL', 1, 10);
    const obstacles = [first, segment('door', 'DOOR', 20, 10), segment('remnant', 'WALL', 20, 30),
      segment('window', 'WINDOW', 35, 30), segment('tip', 'WALL', 35, 45)];
    const offset = { x: 10, y: 1 };
    const planned = planWallGroupMove(first, obstacles, offset, 64, 64);
    expect(planned.kind).toBe('ready');
    if (planned.kind === 'ready') expect(planned.segments.map(item => [item.id, item.start.x, item.start.y])).toEqual([
      ['wall', 11, 2], ['door', 30, 21], ['remnant', 30, 21], ['window', 45, 36], ['tip', 45, 36],
    ]);
    expect(planWallGroupMove(first, obstacles, offset, 50, 64).kind).toBe('bounds');
    const crossing = { ...segment('crossing', 'WALL', 0, 0), ...line(19, 12, 24, 12) };
    expect(planWallGroupMove(first, [...obstacles, crossing], offset, 64, 64).kind).toBe('junction');
    const branch = { ...crossing, ...line(20, 20, 31, 12) };
    expect(planWallGroupMove(first, [...obstacles, branch], offset, 64, 64).kind).toBe('junction');
  });
  it('joins projected cuts to both wall remnants on the same quantized points', () => {
    const diagonal = line(12, 12, 0, 0);
    expect(projectOntoSegment({ x: 7, y: 5 }, diagonal)).toEqual({ point: { x: 6, y: 6 }, fraction: .5 });
    expect(splitWallOpening(diagonal, .9, .23456)).toEqual({
      opening: line(9.185, 9.185, 1.2, 1.2),
      remaining: [line(12, 12, 9.185, 9.185), line(1.2, 1.2, 0, 0)],
    });
  });

  it('omits empty wall remnants and rejects an opening that collapses at precision limits', () => {
    const horizontal = line(0, 2, 20, 2);
    expect(splitWallOpening(horizontal, 0, .5)).toEqual({ opening: line(0, 2, 10, 2), remaining: [line(10, 2, 20, 2)] });
    expect(splitWallOpening(horizontal, 0, 1)).toEqual({ opening: horizontal, remaining: [] });
    expect(splitWallOpening(horizontal, .5, .500001)).toBeNull();
  });

  it('finds a crossing and rejects parallel segments with overlapping bounds', () => {
    expect(segmentsIntersect(line(1, 1, 10, 10), line(1, 10, 10, 1))).toBe(true);
    expect(segmentsIntersect(line(1, 1, 10, 10), line(1, 2, 10, 11))).toBe(false);
  });

  it('includes shared endpoints and collinear overlaps', () => {
    const segment = line(1, 2, 6, 2);
    expect(segmentsIntersect(segment, line(6, 2, 8, 7))).toBe(true);
    expect(segmentsIntersect(segment, line(8, 2, 3, 2))).toBe(true);
    expect(segmentsIntersect(segment, line(7, 2, 9, 2))).toBe(false);
    expect(segmentsIntersect(segment, line(2, 2, 4, 2))).toBe(true);
  });

  it('uses closed bounds and rejects extrapolation in point-on-segment', () => {
    const segment = line(9, 5, 1, 1);
    expect(segmentBounds(segment)).toEqual({ minX: 1, minY: 1, maxX: 9, maxY: 5 });
    expect(pointOnSegment({ x: 5, y: 3 }, segment)).toBe(true);
    expect(pointOnSegment({ x: 11, y: 6 }, segment)).toBe(false);
    expect(segmentFitsScene(segment, 9, 5)).toBe(true);
    expect(segmentFitsScene(segment, 8, 5)).toBe(false);
  });

  it('quantizes consistently for nearly parallel segments at maximum map size', () => {
    const a = line(0, 20, 16384, 20.001);
    const b = line(0, 20.001, 16384, 20);
    const c = line(0, 20.002, 16384, 20.003);
    expect(Array.from({ length: 20 }, () => segmentsIntersect(a, b))).toEqual(Array(20).fill(true));
    expect(segmentsIntersect(b, { start: a.end, end: a.start })).toBe(true);
    expect(segmentsIntersect(a, c)).toBe(false);
  });

  it('rejects degenerate, non-finite and out-of-range input', () => {
    const collapsed = line(1, 1, 1.0002, 1.0002);
    expect(isDegenerateSegment(collapsed)).toBe(true);
    expect(createObstacleSchema.safeParse({ ...wall, ...collapsed }).success).toBe(false);
    expect(segmentsIntersect(collapsed, line(0, 0, 12, 12))).toBe(false);
    for (const x of [NaN, Infinity, -Infinity, -1, 16385]) {
      expect(createObstacleSchema.safeParse({ ...wall, start: { x, y: 0 } }).success).toBe(false);
      expect(segmentsIntersect(line(x, 0, 5, 5), line(1, 7, 5, 2))).toBe(false);
    }
  });

  it('requires an optimistic revision and an explicit background-map disclosure policy', () => {
    expect(updateVisibilityPolicySchema.parse({ enabled: true, backgroundMapPublic: true, expectedRevision: 4 })).toEqual({
      enabled: true, backgroundMapPublic: true, expectedRevision: 4,
    });
    expect(updateVisibilityPolicySchema.safeParse({ enabled: true, expectedRevision: 4 }).success).toBe(false);
    expect(updateVisibilityPolicySchema.safeParse({ enabled: true, backgroundMapPublic: true, expectedRevision: -1 }).success).toBe(false);
  });

  it('rounds coordinates and validates door state independently of secrecy', () => {
    const parsed = createObstacleSchema.parse({ ...wall, start: { x: 0.12345, y: 2.5009 }, kind: 'DOOR', doorState: 'LOCKED', visibility: 'SECRET' });
    expect(parsed.start).toEqual({ x: 0.123, y: 2.501 });
    expect(parsed.visibility).toBe('SECRET');
    expect(createObstacleSchema.safeParse({ ...wall, kind: 'DOOR' }).success).toBe(false);
    expect(createObstacleSchema.safeParse({ ...wall, doorState: 'OPEN' }).success).toBe(false);
    expect(createObstacleSchema.safeParse({ ...wall, kind: 'DOOR', doorState: 'SECRET' }).success).toBe(false);
  });
});
