import { eq } from 'drizzle-orm';
import type { SceneLighting } from '@nri/contracts/geometry';
import { sceneGeometry } from '../../db/schema.js';
import type { Transaction } from '../../security/commandAccess.js';

const defaultLighting: SceneLighting = { ambient: 'DAY', lights: [] };

export async function readSceneLighting(tx: Transaction, sceneId: string): Promise<SceneLighting> {
  const [row] = await tx.select({ lighting: sceneGeometry.lighting }).from(sceneGeometry).where(eq(sceneGeometry.sceneId, sceneId));
  return row?.lighting ?? defaultLighting;
}

export function lightingFitsScene(lighting: SceneLighting, width: number, height: number) {
  return lighting.lights.every(({ position }) => position.x <= width && position.y <= height);
}
