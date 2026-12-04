import { createHash, randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { and, eq, sql } from 'drizzle-orm';
import sharp from 'sharp';
import { sceneGeometryScale } from '@nri/contracts/geometry';
import { alphaAdventureDescription, alphaAdventureTitle, alphaObstacles, alphaScenes, cellSize, drawAlphaMap, mapHeight, mapWidth } from './alphaAdventure.js';
import { uploadDirectory } from './config/runtime.js';
import { db, pool } from './db/index.js';
import {
  assets, auditEvents, campaignRulesLocks, campaigns, characterAdmissions, characters, characterTemplates,
  memberships, sceneGeometry, sceneLayers, sceneObstacles, scenes, tokens, users,
} from './db/schema.js';
import { defaultLayerRows } from './domain/defaultLayers.js';
import { emberGuild, loadBuiltInCharacterPackages } from './modules/characters/builtInPackages.js';

const cast = [
  { name: 'Лея · связист', color: '#b67f63', x: 7, y: 9, embers: 8, resolve: 4, wardcraft: 2 },
  { name: 'Марк · механик', color: '#66969f', x: 15, y: 9, embers: 7, resolve: 3, wardcraft: 4 },
  { name: 'Рен · проводник', color: '#7c9563', x: 6, y: 11, embers: 9, resolve: 5, wardcraft: 2 },
  { name: 'Сторож глубин', color: '#996084', x: 17, y: 6, embers: 10, resolve: 6, wardcraft: 4 },
] as const;

async function seed() {
  const dbURL = URL.parse(process.env.DATABASE_URL ?? '');
  const origin = URL.parse(process.env.WEB_ORIGIN ?? '');
  const email = process.env.NRI_ALPHA_OWNER_EMAIL?.trim().toLowerCase();
  const title = process.argv[2]?.trim() || alphaAdventureTitle;
  if (process.env.NODE_ENV !== 'test' || process.env.NRI_ACCEPTANCE_DEMO !== '1' || dbURL?.hostname !== 'db' ||
      dbURL.pathname !== '/nri_alpha' || origin?.protocol !== 'https:' || origin.hostname !== '127.0.0.1' || !email || title.length > 80) {
    throw new Error('Use the isolated HTTPS acceptance script with an existing NRI_ALPHA_OWNER_EMAIL and a title of at most 80 characters.');
  }
  const [owner] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (!owner) throw new Error('The requested owner account does not exist on this stand.');
  const catalog = loadBuiltInCharacterPackages();
  const pin = catalog.ok && catalog.value.get(emberGuild.packageId, emberGuild.version)?.pin;
  if (!pin) throw new Error('The built-in Ember Guild package failed verification.');
  const maps = await Promise.all(alphaScenes.map((scene) => sharp(Buffer.from(drawAlphaMap(scene))).png({ palette: true }).toBuffer()));
  await mkdir(uploadDirectory, { recursive: true });
  const written: string[] = [];
  try {
    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(18492714)`);
      const [existing] = await tx.select({ id: campaigns.id }).from(campaigns)
        .where(and(eq(campaigns.ownerId, owner.id), eq(campaigns.title, title))).limit(1);
      if (existing) return { campaignId: existing.id, created: false };
      const [campaign] = await tx.insert(campaigns).values({ ownerId: owner.id, title, description: alphaAdventureDescription }).returning();
      if (!campaign) throw new Error('Campaign insert returned no row.');
      const campaignId = campaign.id;
      await tx.insert(memberships).values({ campaignId, userId: owner.id, role: 'OWNER' });
      await tx.insert(campaignRulesLocks).values({ campaignId, ...pin, setByUserId: owner.id });

      const roster = [];
      for (const [index, actor] of cast.entries()) {
        const values = { calling: index === 0 ? 'scribe' : 'warden', resolve: actor.resolve, wardcraft: actor.wardcraft, embers: actor.embers };
        const sheet = { ...pin, formId: 'guild-member', name: actor.name, values };
        const kind = index === 3 ? 'NPC' : 'PC';
        let provenance = {};
        if (kind === 'PC') {
          const [template] = await tx.insert(characterTemplates).values({ ...sheet, ownerUserId: owner.id }).returning();
          if (!template) throw new Error('Character template insert returned no row.');
          const [admission] = await tx.insert(characterAdmissions).values({
            ...sheet, campaignId, applicantUserId: owner.id, originTemplateId: template.id, originTemplateRevision: template.revision,
            status: 'APPROVED', decisionReason: 'APPROVED', decidedAt: new Date(), decidedByUserId: owner.id,
          }).returning();
          if (!admission) throw new Error('Character admission insert returned no row.');
          provenance = { originTemplateId: template.id, admissionId: admission.id };
        }
        const [character] = await tx.insert(characters).values({ ...sheet, ...provenance, kind, campaignId }).returning({ id: characters.id });
        if (!character) throw new Error('Character insert returned no row.');
        roster.push({ ...actor, characterId: character.id });
      }

      for (const [index, spec] of alphaScenes.entries()) {
        const bytes = maps[index]!;
        const storageKey = `${randomUUID()}.png`;
        const path = join(uploadDirectory, storageKey);
        await writeFile(path, bytes, { flag: 'wx' });
        written.push(path);
        const [asset] = await tx.insert(assets).values({
          campaignId, storageKey, name: spec.title + '.png', mediaType: 'image/png', category: 'MAP',
          size: bytes.length, checksum: createHash('sha256').update(bytes).digest('hex'), uploaderId: owner.id,
        }).returning({ id: assets.id });
        if (!asset) throw new Error('Map asset insert returned no row.');
        const [scene] = await tx.insert(scenes).values({
          campaignId, title: spec.title, width: mapWidth, height: mapHeight, gridSize: cellSize,
          backgroundAssetId: asset.id, gridColor: '#b6a48b', gridOpacity: 0.24, gridEnabled: true,
          sortOrder: index, published: index === 0, isActive: index === 0,
          cameraX: mapWidth / 2, cameraY: mapHeight / 2,
        }).returning({ id: scenes.id });
        if (!scene) throw new Error('Scene insert returned no row.');
        const sceneId = scene.id;
        await tx.insert(sceneLayers).values(defaultLayerRows.map((layer) => ({ ...layer, sceneId })));
        await tx.insert(sceneGeometry).values({
          sceneId, revision: 1, obstacleMovementEnabled: true, tacticalVisibilityEnabled: index > 0, lighting: spec.lighting,
        });
        await tx.insert(sceneObstacles).values(alphaObstacles(spec).map(({ start, end, ...fields }) => ({
          sceneId, ...fields, startX: start.x * sceneGeometryScale, startY: start.y * sceneGeometryScale,
          endX: end.x * sceneGeometryScale, endY: end.y * sceneGeometryScale,
        })));
        const actors = index === 2 ? roster : roster.slice(0, 3);
        await tx.insert(tokens).values(actors.map((actor) => ({
          sceneId, name: actor.name, x: index === 0 ? actor.x - 3 : actor.x, y: actor.y,
          color: actor.color, characterId: actor.characterId, visionRadius: 5,
          gmNote: actor.name === 'Сторож глубин' ? 'Предлагает сделку до начала столкновения.' : '',
        })));
      }
      await tx.insert(auditEvents).values({ campaignId, actorId: owner.id, action: 'demo.alpha.seeded', targetId: campaignId });
      return { campaignId, created: true };
    });
    console.info(JSON.stringify(result));
  } catch (error) {
    await Promise.allSettled(written.map((path) => unlink(path)));
    throw error;
  }
}

try { await seed(); }
catch (error) { console.error(error instanceof Error ? error.message : 'Alpha adventure seed failed.'); process.exitCode = 1; }
finally { await pool.end(); }
