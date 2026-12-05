import type { Graphics } from 'pixi.js';
import { projectOntoSegment, type SceneObstacle, type ScenePoint } from '@nri/contracts/geometry';

export function obstacleColor(obstacle: Pick<SceneObstacle, 'kind' | 'visibility' | 'doorState'>) {
  if (obstacle.visibility === 'SECRET') return 0xd298ef;
  if (obstacle.kind === 'WINDOW') return 0x7bcbe0;
  if (obstacle.doorState === 'OPEN') return 0x8ac29a;
  if (obstacle.doorState === 'LOCKED') return 0xff8a81;
  return obstacle.kind === 'DOOR' ? 0xf8bf78 : 0xf3e7d1;
}

export function drawObstacles(graphics: Graphics, obstacles: SceneObstacle[]) {
  graphics.clear();
  const colors = new Map<number, SceneObstacle[]>();
  for (const obstacle of obstacles) {
    const color = obstacleColor(obstacle);
    const group = colors.get(color);
    if (group) group.push(obstacle);
    else colors.set(color, [obstacle]);
  }
  for (const [color, group] of colors) {
    for (const { start, end } of group) graphics.moveTo(start.x, start.y).lineTo(end.x, end.y);
    graphics.stroke({ color: 0x251f1a, width: 8, alpha: 0.9, cap: 'round' });
    for (const { start, end } of group) graphics.moveTo(start.x, start.y).lineTo(end.x, end.y);
    graphics.stroke({ color, width: 4, alpha: 0.95, cap: 'round' });
    for (const { kind, start, end } of group) {
      if (kind === 'WALL') continue;
      const length = Math.hypot(end.x - start.x, end.y - start.y);
      if (length < 8) continue;
      const marker = Math.min(12, length / 4);
      const nx = (end.y - start.y) / length * marker;
      const ny = (start.x - end.x) / length * marker;
      if (kind === 'DOOR') {
        const x = (start.x + end.x) / 2;
        const y = (start.y + end.y) / 2;
        graphics.moveTo(x - nx, y - ny).lineTo(x + nx, y + ny);
      } else {
        graphics.moveTo(start.x + nx, start.y + ny).lineTo(end.x + nx, end.y + ny)
          .moveTo(start.x - nx, start.y - ny).lineTo(end.x - nx, end.y - ny);
      }
      graphics.stroke({ color, width: 3, cap: 'round' });
    }
  }
}

export function pickObstacle(point: ScenePoint, obstacles: SceneObstacle[], tolerance: number) {
  let nearest: SceneObstacle | undefined;
  let distance = tolerance;
  for (const obstacle of obstacles) {
    const { point: nearestPoint } = projectOntoSegment(point, obstacle);
    const gap = Math.hypot(point.x - nearestPoint.x, point.y - nearestPoint.y);
    if (gap < distance) { nearest = obstacle; distance = gap; }
  }
  return nearest;
}

export function obstaclesAt(point: ScenePoint, obstacles: SceneObstacle[], tolerance: number) {
  const hits = obstacles.map(obstacle => {
    const nearest = projectOntoSegment(point, obstacle).point;
    return { obstacle, distance: Math.hypot(point.x - nearest.x, point.y - nearest.y) };
  }).filter(hit => hit.distance < tolerance).sort((a, b) => a.distance - b.distance);
  const nearest = hits[0]?.distance ?? 0;
  return hits.filter(hit => hit.distance - nearest <= tolerance / 5).map(hit => hit.obstacle);
}
