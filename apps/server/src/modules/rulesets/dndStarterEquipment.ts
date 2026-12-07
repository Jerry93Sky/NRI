import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { dndEditionForPackage, dndExpandedLevelOneVersion, isDndLevelOnePackageVersion, type DndEdition } from '@nri/contracts/dnd';
import { readDndLevelOneProfile } from '@nri/contracts/dnd-level-one';
import { blankItem, itemDocumentSchema, type ItemDocument } from '@nri/contracts/item-studio';
import { characters } from '../../db/schema.js';
import type { CampaignContext } from '../characters/persistence.js';
import { checkItemDraft } from '../item-studio/service.js';
import { inventoryCommand } from '../inventory/commands.js';
import { characterHolder, grantHeld } from '../inventory/service.js';
import { exactPin } from './packages.js';

type Slot = 'main-hand' | 'off-hand' | 'armour';
type Equipment = {
  id: string;
  title: string;
  description: string;
  slot?: Slot;
  modifiers?: ItemDocument['modifiers'];
  weight?: number;
};
const chainMail: Equipment = {
  id: 'chain-mail', title: 'Chain Mail', slot: 'armour', description: 'Heavy armour. Base Armor Class 16.',
  modifiers: [{ fieldId: 'armour-base', amount: 6, stack: 'highest' }],
};
const leather: Equipment = {
  id: 'leather-armour', title: 'Leather Armour', slot: 'armour', description: 'Light armour. Base Armor Class 11 plus Dexterity modifier.',
  modifiers: [{ fieldId: 'armour-base', amount: 1, stack: 'highest' }],
};
const shield: Equipment = {
  id: 'shield', title: 'Shield', slot: 'off-hand', description: 'An equipped shield increases Armor Class by 2.',
  modifiers: [{ fieldId: 'armour-bonus', amount: 2, stack: 'sum' }],
};
const weapon = (id: string, title: string, description: string): Equipment => ({ id, title, description, slot: 'main-hand' });
const greatsword = weapon('greatsword', 'Greatsword', 'Martial melee. 2d6 slashing. Heavy, two-handed.');
const shortsword = weapon('shortsword', 'Shortsword', 'Martial melee. 1d6 piercing. Finesse, light.');
const rapier = weapon('rapier', 'Rapier', 'Martial melee. 1d8 piercing. Finesse.');
const quarterstaff = weapon('quarterstaff', 'Quarterstaff', 'Simple melee. 1d6 bludgeoning, or 1d8 when wielded in two hands.');
const longsword = weapon('longsword', 'Longsword', 'Martial melee. 1d8 slashing, or 1d10 when wielded in two hands.');
const spellbook: Equipment = {
  id: 'spellbook', title: 'Spellbook', weight: 3,
  description: 'The wizard’s starting spellbook. Its spells are recorded on the character sheet.',
};
const kit: Partial<Record<NonNullable<ReturnType<typeof readDndLevelOneProfile>>['classId'], (edition: DndEdition) => Equipment[]>> = {
  fighter: () => [greatsword, chainMail],
  rogue: (edition: DndEdition) => [edition === '2014' ? rapier : shortsword, leather],
  wizard: () => [quarterstaff],
  paladin: () => [longsword, chainMail, shield],
};

const expandedWeapon = (id: string, title: string, description: string, weight: number): Equipment => ({ ...weapon(id, title, description), weight });
const dagger = expandedWeapon('dagger', 'Dagger', 'Simple melee. 1d4 piercing, finesse, light, thrown 20/60 ft.', 1);
const greataxe = expandedWeapon('greataxe', 'Greataxe', 'Martial melee. 1d12 slashing, heavy, two-handed.', 7);
const handaxe = expandedWeapon('handaxe', 'Handaxe', 'Simple melee. 1d6 slashing, light, thrown 20/60 ft.', 2);
const spear = expandedWeapon('spear', 'Spear', 'Simple melee. 1d6 piercing in one hand, thrown 20/60 ft.', 3);
const mace = expandedWeapon('mace', 'Mace', 'Simple melee. 1d6 bludgeoning.', 4);
const sickle = expandedWeapon('sickle', 'Sickle', 'Simple melee. 1d4 slashing, light.', 2);
const lightCrossbow = expandedWeapon('light-crossbow', 'Light Crossbow', 'Simple ranged. 1d8 piercing, ammunition, two-handed, 80/320 ft.', 5);
const longbow = expandedWeapon('longbow', 'Longbow', 'Martial ranged. 1d8 piercing, ammunition, heavy, two-handed, 150/600 ft.', 2);
const shortbow = expandedWeapon('shortbow', 'Shortbow', 'Simple ranged. 1d6 piercing, ammunition, two-handed, 80/320 ft.', 2);
const scimitar = expandedWeapon('scimitar', 'Scimitar', 'Martial melee. 1d6 slashing, finesse, light.', 3);
const flail = expandedWeapon('flail', 'Flail', 'Martial melee. 1d8 bludgeoning.', 2);
const javelin = expandedWeapon('javelin', 'Javelin', 'Simple melee. 1d6 piercing, thrown 30/120 ft.', 2);
const dart = weapon('dart', 'Dart', 'Simple ranged. 1d4 piercing, finesse, thrown 20/60 ft. Weight is ¼ lb each.');
const armour = (id: string, title: string, description: string, bonus: number, weight: number): Equipment => ({
  id, title, description, weight, slot: 'armour', modifiers: [{ fieldId: 'armour-base', amount: bonus, stack: 'highest' }],
});
const chainShirt = armour('chain-shirt', 'Chain Shirt', 'Medium armour. Base Armor Class 13, plus Dexterity modifier up to +2.', 3, 20);
const scale = armour('scale-mail', 'Scale Mail', 'Medium armour. Base Armor Class 14, plus Dexterity modifier up to +2.', 4, 45);
const studded = armour('studded-leather', 'Studded Leather', 'Light armour. Base Armor Class 12 plus Dexterity modifier.', 2, 13);
const grade = { 'chain-mail': 3, 'chain-shirt': 2, 'scale-mail': 2, 'leather-armour': 1, 'studded-leather': 1 } as const;
const weights: Record<string, number> = { 'chain-mail': 55, 'leather-armour': 10, shield: 6, greatsword: 6, shortsword: 2, rapier: 2, quarterstaff: 4, longsword: 3 };
const expandedKits: Record<NonNullable<ReturnType<typeof readDndLevelOneProfile>>['classId'], (edition: DndEdition) => Equipment[]> = {
  fighter: (edition) => [greatsword, chainMail, flail, ...Array.from({ length: edition === '2024' ? 8 : 2 }, () => edition === '2024' ? javelin : handaxe)],
  rogue: (edition) => [edition === '2014' ? rapier : shortsword, leather, shortbow, dagger, dagger],
  wizard: (edition) => edition === '2024' ? [dagger, dagger, quarterstaff, spellbook] : [quarterstaff, spellbook],
  paladin: (edition) => [longsword, chainMail, shield, ...Array.from({ length: edition === '2024' ? 6 : 5 }, () => javelin)],
  barbarian: (edition) => [greataxe, ...Array.from({ length: edition === '2024' ? 4 : 2 }, () => handaxe),
    ...(edition === '2014' ? Array.from({ length: 4 }, () => javelin) : [])],
  bard: (edition) => edition === '2014' ? [rapier, dagger, leather] : [dagger, dagger, leather],
  cleric: (edition) => [mace, edition === '2014' ? chainMail : chainShirt, shield, ...(edition === '2014' ? [lightCrossbow] : [])],
  druid: (edition) => [...(edition === '2014' ? [] : [sickle]), quarterstaff, leather, shield],
  monk: (edition) => edition === '2014' ? [shortsword, ...Array.from({ length: 10 }, () => dart)]
    : [spear, ...Array.from({ length: 5 }, () => dagger)],
  ranger: (edition) => edition === '2014' ? [shortsword, shortsword, leather, longbow] : [scimitar, shortsword, studded, longbow],
  sorcerer: (edition) => [edition === '2014' ? lightCrossbow : spear, dagger, dagger],
  warlock: (edition) => [edition === '2014' ? lightCrossbow : sickle, leather, dagger, dagger],
};

function expandedKit(profile: NonNullable<ReturnType<typeof readDndLevelOneProfile>>, edition: DndEdition) {
  if (profile.equipment === 'wealth') return [];
  if (profile.equipment === 'archer-kit') return [longbow, leather];
  const items = expandedKits[profile.classId](edition);
  return profile.equipment === 'scale-kit' ? items.map(item => item === leather ? scale : item) : items;
}

async function publishedStarter(ctx: CampaignContext, pin: ReturnType<typeof exactPin>, item: Equipment) {
  // The enclosing admission holds the campaign write lock. Definitions are shared only inside that campaign.
  const key = `dnd-${pin.packageId}-${pin.version}-${ctx.campaignId}-${item.id}`;
  const { rows } = await ctx.tx.execute<{ id: string }>(sql`SELECT id FROM item_definitions
    WHERE campaign_id=${ctx.campaignId} AND sample_key=${key}`);
  if (rows[0]) return rows[0].id;
  const id = randomUUID();
  const expanded = pin.version === dndExpandedLevelOneVersion;
  const modifiers = [...item.modifiers ?? []];
  const armourGrade = grade[item.id as keyof typeof grade];
  if (expanded && armourGrade) modifiers.push({ fieldId: 'armour-grade', amount: armourGrade, stack: 'highest' });
  if (expanded && item.id === 'shield') modifiers.push({ fieldId: 'shield-equipped', amount: 1, stack: 'highest' });
  const document = itemDocumentSchema.parse({
    ...blankItem(item.title), category: item.slot === 'main-hand' ? 'weapon' : item.slot ? 'armour' : 'supply', rulesPin: pin,
    description: item.description, slots: item.slot ? [item.slot] : [], modifiers,
    ...(expanded && { weight: item.weight ?? weights[item.id] ?? null }),
    tags: item.slot === 'main-hand' ? ['dnd-weapon-' + item.id] : [],
  });
  await checkItemDraft(ctx.tx, ctx.userId, document, true);
  const data = JSON.stringify(document);
  await ctx.tx.execute(sql`INSERT INTO item_definitions(id,owner_id,campaign_id,document,sample_key)
    VALUES(${id},${ctx.userId},${ctx.campaignId},${data}::jsonb,${key})`);
  await ctx.tx.execute(sql`INSERT INTO item_revisions(definition_id,revision,document) VALUES(${id},1,${data}::jsonb)`);
  return id;
}

export async function issueDndLevelOneStartingEquipment(ctx: CampaignContext, row: typeof characters.$inferSelect) {
  const edition = dndEditionForPackage(row);
  if (!edition || !isDndLevelOnePackageVersion(row.version) || row.kind !== 'PC') return;
  const profile = readDndLevelOneProfile(row.values);
  if (!profile) return;
  const expanded = row.version === dndExpandedLevelOneVersion;
  const items = expanded ? expandedKit(profile, edition) : kit[profile.classId]?.(edition);
  if (!items) return;
  // The personal preview includes the starting armour. The campaign sheet gets the same modifiers from real equipment.
  await ctx.tx.update(characters).set({ values: { ...row.values, 'armour-base': 10, 'armour-bonus': 0,
    ...(expanded && { 'armour-grade': 0, 'shield-equipped': 0 }) } })
    .where(eq(characters.id, row.id));
  const holder = characterHolder(row.id);
  const pin = exactPin(row);
  const occupied = new Set<Slot>();
  for (const item of items) {
    const definitionId = await publishedStarter(ctx, pin, item);
    const id = await grantHeld(ctx, holder, definitionId, 1, 1);
    if (item.slot && !occupied.has(item.slot)) {
      await inventoryCommand(ctx, row.id, randomUUID(), { kind: 'equip', id, slot: item.slot, expectedVersion: 1 });
      occupied.add(item.slot);
    }
  }
}
