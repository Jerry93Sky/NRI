import { z } from 'zod';
import { obstacleKindSchema, type ScenePoint } from '@nri/contracts/geometry';

// A deliberately narrow adapter. VTT token coordinates are in cells, walls in
// scene pixels. Three's horizontal plane is XZ. Floor scenes have independent IDs.
export const isFordScene = (scene: {
  title: string;
  projection?: string | undefined;
  backgroundAssetId: string | null;
  unitsPerCell: number;
  unitLabel: string;
  gridOffsetX: number;
  gridOffsetY: number;
}) =>
  /^Ольховый брод · 3D(?: · .+)?$/u.test(scene.title) &&
  !scene.backgroundAssetId &&
  (scene.projection ?? 'TOP_DOWN') === 'TOP_DOWN' &&
  scene.gridOffsetX === 0 &&
  scene.gridOffsetY === 0 &&
  scene.unitsPerCell === 5 &&
  scene.unitLabel === 'ft';
export const footInMetres = 0.3048;
export function spatialScale(gridSize: number, unitsPerCell: number) {
  if (!(gridSize > 0 && unitsPerCell > 0 && Number.isFinite(gridSize) && Number.isFinite(unitsPerCell)))
    throw new RangeError('INVALID_SPATIAL_SCALE');
  const cell = unitsPerCell * footInMetres,
    pixel = cell / gridSize;
  return {
    cell,
    pixel,
    token: ({ x, y }: ScenePoint) => ({ x: x * cell, y: 0, z: y * cell }),
    scene: ({ x, y }: ScenePoint) => ({ x: x * pixel, y: 0, z: y * pixel }),
    scenePoint: ({ x, z }: { x: number; z: number }) => ({ x: x / pixel, y: z / pixel }),
    distance: (a: ScenePoint, b: ScenePoint) => (Math.hypot(a.x - b.x, a.y - b.y) / gridSize) * unitsPerCell,
  };
}
const position = z.strictObject({ x: z.number().min(0).max(16384), y: z.number().min(0).max(16384) });
export const spatialSceneSchema = z.strictObject({
  sceneId: z.uuid(),
  revision: z.int().nonnegative(),
  segments: z
    .array(
      z.strictObject({
        id: z.uuid(),
        start: position,
        end: position,
        kind: obstacleKindSchema,
        open: z.boolean(),
      }),
    )
    .max(2048),
});
export type SpatialScene = z.infer<typeof spatialSceneSchema>;
