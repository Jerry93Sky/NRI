import { floorMatch } from '../geometry/floor.js';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { evaluateRuleFields } from '@nri/contracts/rules';
import type { RuleCommand } from '@nri/contracts/rule-http';
import type { DndEdition } from '@nri/contracts/dnd';
import { characters, scenes, tokens } from '../../db/schema.js';
import { fail, type CampaignContext } from '../characters/persistence.js';
import { readSceneLighting } from '../geometry/lightingState.js';
import { readPlayerSceneProjection, readVisionBlockers } from '../visibility/projection.js';
import { createSceneSight } from '../visibility/sight.js';
import { effectiveRuleValues } from '../inventory/effective.js';
import { publishedPackage, ruleForm, RulesFault } from './packages.js';
import type { DndWeapon } from './dnd.js';

type Target = NonNullable<RuleCommand['boardTarget']>;
type Reach = readonly [normal: number, maximum: number];
const rangedWeaponReach: Record<string, Reach> = {
  'light-crossbow': [80, 320], shortbow: [80, 320], longbow: [150, 600], dart: [20, 60],
};
const spellAttackReach: Record<string, number> = {
  'fire-bolt': 120, 'ray-of-frost': 60, 'shocking-grasp': 5, 'eldritch-blast': 120, 'thorn-whip': 30,
  'guiding-bolt': 120,
};

export function boardAttackReach(edition: DndEdition, weapon: DndWeapon | null, spellId?: string): Reach | null {
  if (spellId) {
    const range = spellId === 'produce-flame' ? (edition === '2024' ? 60 : 30) : spellAttackReach[spellId];
    return range ? [range, range] : null;
  }
  if (!weapon) return null;
  return weapon.ranged ? rangedWeaponReach[weapon.id] ?? null : [5, 5];
}

export async function boardSourceTokenIds(ctx: CampaignContext, characterId: string, sceneId: string) {
  const sources = await ctx.tx.select({ id: tokens.id }).from(tokens)
    .innerJoin(scenes, eq(scenes.id, tokens.sceneId))
    .where(and(eq(scenes.id, sceneId), eq(scenes.campaignId, ctx.campaignId), isNull(scenes.archivedAt),
      eq(tokens.characterId, characterId), isNull(tokens.deletedAt),
      ctx.manager ? undefined : and(eq(scenes.isActive, true), eq(tokens.ownerUserId, ctx.userId), eq(tokens.hidden, false))))
    .orderBy(asc(tokens.id));
  return sources.map(token => token.id);
}

export async function resolveBoardParticipants(ctx: CampaignContext, actorCharacterId: string, input: Target) {
  const [scene] = await ctx.tx.select().from(scenes).where(and(eq(scenes.id, input.sceneId),
    eq(scenes.campaignId, ctx.campaignId), isNull(scenes.archivedAt))).for('share');
  if (!scene || (!ctx.manager && !scene.isActive)) fail(404, 'NOT_FOUND');
  const placements = await ctx.tx.select().from(tokens).where(and(eq(tokens.sceneId, scene.id), isNull(tokens.deletedAt),
    inArray(tokens.id, [input.sourceTokenId, input.targetTokenId]))).orderBy(asc(tokens.id)).for('share');
  const source = placements.find(token => token.id === input.sourceTokenId);
  const target = placements.find(token => token.id === input.targetTokenId);
  if (!source || source.characterId !== actorCharacterId || !target?.characterId || target.characterId === actorCharacterId ||
      (!ctx.manager && (source.ownerUserId !== ctx.userId || source.hidden || target.hidden))) fail(404, 'NOT_FOUND');
  const sameFloor=await floorMatch(ctx.tx,ctx.campaignId,scene.id);
  if (!sameFloor(source.id,target.id)) fail(404, 'NOT_FOUND');
  if (!ctx.manager) {
    const current = await readPlayerSceneProjection(ctx.tx, scene, ctx.userId);
    if (current && !current.tokenIds.has(target.id)) fail(404, 'NOT_FOUND');
  }
  return { scene, source, target };
}

export async function resolveDndBoardTarget(ctx: CampaignContext, actorCharacterId: string, input: Target, [normal, maximum]: Reach) {
  const { scene, source, target } = await resolveBoardParticipants(ctx, actorCharacterId, input);
  const [lighting, blockers] = await Promise.all([readSceneLighting(ctx.tx, scene.id), readVisionBlockers(ctx.tx, scene.id)]);
  const toWorld = (token: typeof source) => ({ x: token.x * scene.gridSize, y: token.y * scene.gridSize });
  const ray = createSceneSight(scene, [{ origin: toWorld(source), radius: Math.hypot(scene.width, scene.height) }], blockers);
  if (!ray.canSeePoint(toWorld(target))) fail(404, 'NOT_FOUND');
  const cells = Math.max(Math.abs(source.x - target.x), Math.abs(source.y - target.y));
  const squareFeet = lighting.vision?.feetPerCell ?? (scene.unitLabel.toLowerCase() === 'ft' ? scene.unitsPerCell : 5);
  const distance = cells * squareFeet;
  if (distance > maximum + 1e-6) throw new RulesFault(422, 'TARGET_OUT_OF_RANGE');
  const [character] = await ctx.tx.select().from(characters).where(and(eq(characters.id, target.characterId!),
    eq(characters.campaignId, ctx.campaignId), isNull(characters.archivedAt))).for('share');
  if (!character || character.formatVersion !== 2) fail(404, 'NOT_FOUND');
  const definition = await publishedPackage(ctx.tx, character);
  const values = await effectiveRuleValues(ctx.tx, character, ruleForm(definition, character.formId));
  const derived = evaluateRuleFields(definition, character.formId, values);
  const armourClass = derived.ok ? derived.value['armour-class'] : undefined;
  if (typeof armourClass !== 'number' || !Number.isInteger(armourClass) || armourClass < 0 || armourClass > 50)
    throw new RulesFault(422, 'TARGET_ARMOUR_UNAVAILABLE');
  return { armourClass, longRange: distance > normal + 1e-6, characterId: character.id, characterRevision: character.revision,
    targetPackageId: character.packageId, targetPackageVersion: character.version };
}
