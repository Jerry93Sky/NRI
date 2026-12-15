import { villageLook } from '../characters/villageLooks.js';
import {combatUnits} from './combat.js';
import { environmentView } from './environment.js';
import { noticeMovement } from '../initiative/stealth.js';
import { and, asc, eq, gt, isNull } from 'drizzle-orm';
import { studioSchema, type Studio, isFordScene, spatialSceneSchema } from '@nri/contracts/spatial';
import { spatialDemoCampaignId } from '../../config/runtime.js';
import { db } from '../../db/index.js';
import { characterLooks, characters, tokens, sceneObstacles, sceneStudios, type scenes } from '../../db/schema.js';
import {
  lockCampaignSceneActor,
  commandSessionIsActive,
  type Transaction,
} from '../../security/commandAccess.js';
import { readGeometrySettings, obstacleSegment } from './service.js';

// Only non-production operators can opt a disposable public campaign into
// this experiment. A title alone never authorizes reading geometry.
export function demoScene(scene: typeof scenes.$inferSelect) {
  return (
    scene.campaignId === spatialDemoCampaignId && scene.isActive && !scene.archivedAt && isFordScene(scene)
  );
}
export async function publicSegments(tx: Transaction, scene: typeof scenes.$inferSelect) {
  if (!demoScene(scene)) return null;
  const rows = await tx
    .select()
    .from(sceneObstacles)
    .where(eq(sceneObstacles.sceneId, scene.id))
    .orderBy(asc(sceneObstacles.id))
    .limit(2049);
  if (rows.length > 2048 || rows.some((item) => item.visibility !== 'STANDARD')) return null;
  return rows.map((item) => ({
    id: item.id,
    kind: item.kind,
    open: item.doorState === 'OPEN',
    ...obstacleSegment(item),
  }));
}
export function readSpatial(tokenHash: string, sceneId: string, write?: Studio) {
  return db.transaction(async (tx) => {
    const actor = await lockCampaignSceneActor(tx, tokenHash, sceneId, {
      sceneStrength: write ? 'update' : 'share',
    });
    if ('error' in actor) return null;
    const manager = actor.role === 'GM' || actor.role === 'OWNER';
    if (write && (!manager || !write.private)) return null;
    const scene = manager ? { ...actor.scene, isActive: true } : actor.scene;
    if (!demoScene(scene)) return null;
    const geometry = await readGeometrySettings(tx, sceneId);
    if (geometry.tacticalVisibilityEnabled) return null;
    const segments = await publicSegments(tx, scene);
    if (!segments || !(await commandSessionIsActive(tx, tokenHash))) return null;
    let studio = await readStudio(tx, sceneId);
    if (write) {
      if (write.revision !== studio.revision) return 'conflict' as const;
      studio = { ...write, revision: studio.revision + 1 };
      const data = { document: studio, revision: studio.revision };
      await tx
        .insert(sceneStudios)
        .values({ sceneId, ...data })
        .onConflictDoUpdate({ target: sceneStudios.sceneId, set: data });
      await noticeMovement(tx,sceneId);
    }
    const { revision, props, dusk, atmosphere } = studio;
    // Only cosmetics of already visible placements cross the scene boundary.
    const looks = await tx.select({id:tokens.id,look:characterLooks.appearance,marker:tokens.marker,
      controller:tokens.ownerUserId,owner:characters.ownerUserId,kind:characters.kind}).from(tokens)
      .innerJoin(characters,and(eq(characters.id,tokens.characterId),eq(characters.campaignId,scene.campaignId)))
      .leftJoin(characterLooks,eq(characterLooks.characterId,characters.id))
      .where(and(eq(tokens.sceneId,sceneId),isNull(tokens.deletedAt),isNull(characters.archivedAt),
        manager ? undefined : and(eq(tokens.hidden,false),gt(tokens.opacity,0))));
    return spatialSceneSchema.parse({
      looks:Object.fromEntries(looks.flatMap(row=>{
        const fallback=row.kind==='PC'&&row.controller&&row.controller===row.owner?villageLook(row.marker):null;
        const look=row.look??fallback;
        return look?[[row.id,look]]:[];
      })),
      sceneId,
      revision: geometry.revision,
      segments,
      combat: await combatUnits(tx,scene,manager,actor.userId,studio.private?.shareNpcDefence),
      environment: await environmentView(tx,sceneId,scene.campaignId,manager,actor.userId),
      studio: manager ? studio : { revision, props, dusk, atmosphere },
    });
  });
}

export async function readStudio(tx: Transaction, sceneId: string) {
  const [row] = await tx.select().from(sceneStudios).where(eq(sceneStudios.sceneId, sceneId));
  return studioSchema.parse(
    row?.document ?? {
      revision: 0,
      props: [],
      dusk: false,
      private: { kits: [], enemies: [], zone: null, note: '' },
    },
  );
}
