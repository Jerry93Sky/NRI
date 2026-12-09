import type { SceneLighting, ScenePoint } from '@nri/contracts/geometry';
import { createSceneSight } from '../visibility/sight.js';
import { ambientBrightness, canLightReachDirection } from '../visibility/illumination.js';
import type { VisionBlocker } from './lineOfSight.js';

type Color = [number, number, number];
const channels = [0, 1, 2] as const;

/** Tint is applied after the cell's independent visibility and illumination checks. */
export function createLightShading(scene: { width: number; height: number }, lighting: SceneLighting,
  blockers: VisionBlocker[], playerCanSee: (point: ScenePoint) => boolean,
  visiblePath: (origin: ScenePoint, point: ScenePoint) => boolean = () => true) {
  const lights = lighting.lights.filter(({ enabled, position }) => enabled !== false && playerCanSee(position)).map((light) => ({
    ...light,
    tintChannels: channels.map((channel) => Number.parseInt(light.tint.slice(1 + 2 * channel, 3 + 2 * channel), 16) / 255),
    sight: createSceneSight(scene, [{ origin: light.position, radius: light.radius }], blockers),
  }));
  const ambient = ambientBrightness(lighting);
  return (point: ScenePoint): Color => {
    const factors: Color = [ambient, ambient, ambient];
    for (const light of lights) {
      if (!canLightReachDirection(point, light) || !light.sight.canSeePoint(point) || !visiblePath(light.position, point)) continue;
      const falloff = light.intensity * Math.max(0, 1 - Math.hypot(point.x - light.position.x, point.y - light.position.y) / light.radius);
      for (const channel of channels) factors[channel] = Math.min(1.25, factors[channel] + falloff * light.tintChannels[channel]!);
    }
    return factors;
  };
}
