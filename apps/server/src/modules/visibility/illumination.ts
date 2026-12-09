import type { SceneLighting, SceneLight, ScenePoint, SceneVision } from '@nri/contracts/geometry';
import type { VisionBlocker } from '../geometry/lineOfSight.js';
import { createSceneSight } from './sight.js';

type Light = 'bright' | 'dim' | 'darkness' | 'magical-darkness';
type Obscurement = 'none' | 'light' | 'heavy';
type Perception = { light: Light; obscurement: Obscurement };

type Anchor = { id: string; x: number; y: number; hidden: boolean; deletedAt: Date | null };
export function resolveTokenLights(lighting: SceneLighting, tokens: Anchor[], gridSize: number): SceneLighting {
  const anchors = new Map(tokens.filter(({ hidden, deletedAt }) => !hidden && !deletedAt).map((token) => [token.id, token]));
  const hidden = lighting.vision?.enabled ? lighting.vision.fogAreas?.filter(({ effect }) => effect === 'HIDE') ?? [] : [];
  return { ...lighting, lights: lighting.lights.flatMap((light) => {
    if (!light.tokenId) return [light];
    const token = anchors.get(light.tokenId);
    return token ? [{ ...light, position: { x: token.x * gridSize, y: token.y * gridSize } }] : [];
  }).filter(({ position }) => !hidden.some((area) => fogAreaIntersects(area, [position]))) };
}

export function canLightReachDirection(point: ScenePoint, { position, cone }: SceneLight) {
  if (!cone || (point.x === position.x && point.y === position.y)) return true;
  const angle = Math.atan2(point.y - position.y, point.x - position.x) * 180 / Math.PI;
  const displacement = (angle - cone.heading + 540) % 360 - 180;
  return Math.abs(displacement) <= cone.spread / 2;
}

export function blockersForLight(lighting: SceneLighting, blockers: VisionBlocker[]) {
  const choices = new Map(lighting.vision?.lightBlocking?.map(({ obstacleId, blocksLight }) => [obstacleId, blocksLight]));
  return blockers.map((blocker) => ({ ...blocker, blocksVision: choices.get(blocker.id) ?? blocker.blocksVision }));
}

function bounds(points: ScenePoint[]) {
  const x = points.map((point) => point.x);
  const y = points.map((point) => point.y);
  return { left: Math.min(...x), right: Math.max(...x), top: Math.min(...y), bottom: Math.max(...y) };
}

type Area = NonNullable<SceneVision['fogAreas']>[number];
export function fogAreaIntersects({ position, width, height }: Area, points: ScenePoint[]) {
  const { left, right, top, bottom } = bounds(points);
  return position.x <= right && position.y <= bottom && position.x + width >= left && position.y + height >= top;
}

export function fogAreaContains({ position, width, height }: Area, points: ScenePoint[]) {
  return points.every(({ x, y }) => x >= position.x && x <= position.x + width && y >= position.y && y <= position.y + height);
}

export function ambientBrightness({ ambient, ambientLevel }: SceneLighting) {
  return ambientLevel ?? (ambient === 'DAY' ? 1 : ambient === 'TWILIGHT' ? 0.62 : 0.3);
}

function lightInDndTerms(lighting: SceneLighting): Light {
  const brightness = ambientBrightness(lighting);
  return brightness >= 0.75 ? 'bright' : brightness >= 0.45 ? 'dim' : 'darkness';
}

export function createSceneIllumination(scene: { width: number; height: number }, lighting: SceneLighting, blockers: VisionBlocker[]) {
  const ambient = lightInDndTerms(lighting);
  const occluders = blockersForLight(lighting, blockers);
  const sources = lighting.lights.filter(({ enabled }) => enabled !== false).map((light) => ({
    light,
    sight: createSceneSight(scene, [{ origin: light.position, radius: light.radius }], occluders),
    brightRadius: light.brightRadius ?? Math.floor(light.radius / 2),
  }));
  return (points: ScenePoint[]): Perception => {
    let light = ambient;
    let obscurement: Obscurement = 'none';
    if (lighting.vision?.zones?.length) {
      const { left, right, top, bottom } = bounds(points);
      for (const zone of lighting.vision.zones) {
        // The entire footprint must be safe to display. Treat a border cell as inside the dark area.
        const x = Math.max(left, Math.min(right, zone.position.x));
        const y = Math.max(top, Math.min(bottom, zone.position.y));
        if ((x - zone.position.x) ** 2 + (y - zone.position.y) ** 2 > zone.radius ** 2) continue;
        if (zone.effect === 'MAGICAL_DARKNESS') light = 'magical-darkness';
        if (zone.effect === 'DARKNESS' && light !== 'magical-darkness') light = 'darkness';
        if (zone.effect === 'HEAVY_OBSCUREMENT') obscurement = 'heavy';
        if (zone.effect === 'LIGHT_OBSCUREMENT' && obscurement === 'none') obscurement = 'light';
      }
    }
    if (light === 'magical-darkness' || light === 'bright') return { light, obscurement };
    for (const source of sources) {
      const { position, radius } = source.light;
      const inRadius = (distance: number) => points.every((point) => (point.x - position.x) ** 2 + (point.y - position.y) ** 2 <= distance ** 2);
      if (!inRadius(radius) || !points.every((point) => canLightReachDirection(point, source.light))) continue;
      const illuminated = points.length === 1 ? source.sight.canSeePoint(points[0]!) : source.sight.canSeeFootprint(points);
      if (!illuminated) continue;
      if (source.brightRadius > 0 && inRadius(source.brightRadius)) return { light: 'bright', obscurement };
      light = 'dim';
    }
    return { light, obscurement };
  };
}
