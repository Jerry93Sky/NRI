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
const prop = z.strictObject({
  id: z.uuid(),
  group: z.uuid(),
  kind: z.enum([
    'tent',
    'fire',
    'crates',
    'lamp',
    'barrel',
    'rug',
    'oak',
    'house',
    'well',
    'table',
    'stall',
    'hearth',
    'boat',
    'flowers',
    'horse',
    'rock',
    'pine',
    'shrine',
    'bed',
    'bench',
    'willow',
    'fountain',
    'hay',
    'casks',
    'road',
    'chapel',
  ]),
  x: z.number().min(0).max(1920),
  y: z.number().min(0).max(1920),
  angle: z.number().min(-360).max(360),
  scale: z.number().min(0.35).max(2),
  coverWidth: z.number().min(0).max(8).optional(),
  material: z.int().min(0).max(3),
});
const props = z
  .array(prop)
  .max(256)
  .refine((rows) => new Set(rows.map((r) => r.id)).size === rows.length);
export const studioSchema = z.strictObject({
  revision: z.int().nonnegative(),
  props,
  dusk: z.boolean(),
  private: z
    .strictObject({
      kits: z
        .array(z.strictObject({ name: z.string().trim().min(1).max(32), parts: props.min(1).max(40) }))
        .max(12),
      scores: z
        .record(z.uuid(), z.int().min(-9999).max(9999))
        .refine((v) => Object.keys(v).length <= 256)
        .optional(),
      enemies: z.array(z.uuid()).max(24),
      note: z.string().max(800),
      zone: z
        .strictObject({
          x: z.number().min(0).max(1920),
          y: z.number().min(0).max(1920),
          radius: z.number().min(32).max(512),
        })
        .nullable(),
    })
    .optional(),
});
export type Studio = z.infer<typeof studioSchema>;
export type Prop = Studio['props'][number];
// Width is in unscaled five-foot cells. Village Studio uses 32 pixels per cell.
export function coverCorners(p:Pick<Prop,'x'|'y'|'scale'|'angle'|'coverWidth'>):ScenePoint[]{
  if(!p.coverWidth)return [];
  const angle=p.angle*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const w=p.coverWidth*16*p.scale,h=Math.min(8*p.scale,w);
  return [[-w,-h],[w,-h],[w,h],[-w,h]].map(([x=0,y=0])=>({x:p.x+x*c-y*s,y:p.y+x*s+y*c}));
}
export const spatialSceneSchema = z.strictObject({
  studio: studioSchema.optional(),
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
