import { dndLevelOneOptions, readDndLevelOneProfile } from '@nri/contracts/dnd-level-one';
import type { DndEdition } from '@nri/contracts/dnd';
import type { LinkedSceneSight } from '@nri/contracts/geometry';
import type { RuleForm } from '@nri/contracts/rules';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { characters, ruleCharacterStates, scenes } from '../../db/schema.js';
import type { Transaction } from '../../security/commandAccess.js';
import { applyModifiers, equippedEffects } from '../inventory/effective.js';
import { officialVersions } from '../rulesets/packages.js';

type Character = typeof characters.$inferSelect;
type Placement = { id: string; characterId: string | null; ownerUserId: string | null; visionRadius: number; hidden: boolean };
type SightCharacter = Pick<Character, 'id' | 'kind' | 'campaignId' | 'ownerUserId' | 'packageId' | 'version' |
  'digest' | 'formatVersion' | 'semanticsVersion' | 'formId' | 'values'>;
type Origin = { id: string; speed: number; darkvision: number; size?: 'tiny' | 'small' | 'medium' };
const stopped = new Set(['unconscious', 'dead', 'dying', 'petrified']);
const immobile = new Set(['grappled', 'paralyzed', 'restrained', 'stunned']);

function dndForm(row: SightCharacter): { edition: DndEdition; form: RuleForm } | null {
  const edition = row.packageId === 'everdoor.dnd-2014' ? '2014' : row.packageId === 'everdoor.dnd-2024' ? '2024' : null;
  if (!edition) return null;
  const definition = officialVersions.find(({ pin }) => pin.packageId === row.packageId && pin.version === row.version &&
    pin.digest === row.digest && pin.formatVersion === row.formatVersion && pin.semanticsVersion === row.semanticsVersion)?.definition;
  const form = definition?.forms.find(({ id, fields }) => id === row.formId && fields.some(field => field.id === 'creation-profile'));
  return form ? { edition, form } : null;
}

export function resolveLinkedCharacterSight(placement: Placement, row: SightCharacter, states: readonly string[],
  effects: Pick<Awaited<ReturnType<typeof equippedEffects>>, 'modifiers' | 'states'>): LinkedSceneSight | null {
  if (placement.hidden || placement.characterId !== row.id || row.kind !== 'PC' || !placement.ownerUserId ||
    placement.ownerUserId !== row.ownerUserId) return null;
  const rule = dndForm(row);
  if (!rule) return null;
  const stored = readDndLevelOneProfile(row.values);
  if (!stored) return null;
  const origins: readonly Origin[] = dndLevelOneOptions(rule.edition, row.version).origins;
  const origin = origins.find(({ id }) => id === stored.originId);
  if (!origin) return null;
  const conditions = [...states, ...effects.states];
  const hasNoSight = row.values['hit-points'] === 0 || conditions.some(condition => stopped.has(condition));
  const values = applyModifiers(row.values, rule.form, effects.modifiers);
  const speed = typeof values.speed === 'number' && Number.isFinite(values.speed) ? values.speed : origin.speed;
  const capabilities: LinkedSceneSight['profile']['capabilities'] = hasNoSight ? [] : [{ sense: 'normal' }];
  if (!hasNoSight && origin.darkvision > 0) capabilities.push({ sense: 'darkvision', rangeFt: origin.darkvision });
  return {
    tokenId: placement.id,
    profile: { edition: rule.edition, capabilities, blinded: conditions.includes('blinded') },
    // Keep an explicit token range. For an untouched token, the tabletop caps ordinary sight at 64 squares.
    normalRangeCells: placement.visionRadius || 64,
    speedFt: hasNoSight || conditions.some(condition => immobile.has(condition)) ? 0 : speed,
    size: origin.size ?? (stored.originId === 'human' && rule.edition === '2024' ? null : 'medium'),
  };
}

export async function readLinkedCharacterSight(tx: Transaction, sceneId: string, placements: readonly Placement[], lockCharacters = false) {
  const candidates = placements.filter(({ characterId, ownerUserId, hidden }) => characterId && ownerUserId && !hidden);
  if (!candidates.length) return new Map<string, LinkedSceneSight>();
  const ids = [...new Set(candidates.flatMap(({ characterId }) => characterId ? [characterId] : []))];
  const owners = [...new Set(candidates.flatMap(({ ownerUserId }) => ownerUserId ? [ownerUserId] : []))];
  const selection = tx.select({ row: {
    id: characters.id, kind: characters.kind, campaignId: characters.campaignId, ownerUserId: characters.ownerUserId,
    packageId: characters.packageId, version: characters.version, digest: characters.digest, formatVersion: characters.formatVersion,
    semanticsVersion: characters.semanticsVersion, formId: characters.formId, values: characters.values,
  }, states: ruleCharacterStates.states }).from(characters)
    .innerJoin(scenes, and(eq(scenes.id, sceneId), eq(scenes.campaignId, characters.campaignId)))
    .leftJoin(ruleCharacterStates, eq(ruleCharacterStates.characterId, characters.id))
    .where(and(inArray(characters.id, ids), inArray(characters.ownerUserId, owners), eq(characters.kind, 'PC'),
      isNull(characters.archivedAt))).orderBy(asc(characters.id));
  const valid = await (lockCharacters ? selection.for('share', { of: characters }) : selection);
  const sources = new Map<string, LinkedSceneSight>();
  for (const { row, states } of valid) {
    const linked = candidates.filter(placement => placement.characterId === row.id && placement.ownerUserId === row.ownerUserId);
    if (!linked.length || !dndForm(row)) continue;
    const effects = await equippedEffects(tx, row);
    for (const placement of linked) {
      const source = resolveLinkedCharacterSight(placement, row, states ?? [], effects);
      if (source) sources.set(placement.id, source);
    }
  }
  return sources;
}
