import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { dndEditionForPackage, dndLevelOneVersion, type DndEdition } from '@nri/contracts/dnd';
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
  slot: Slot;
  modifiers?: ItemDocument['modifiers'];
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
const kit = {
  fighter: () => [greatsword, chainMail],
  rogue: (edition: DndEdition) => [edition === '2014' ? rapier : shortsword, leather],
  wizard: () => [quarterstaff],
  paladin: () => [longsword, chainMail, shield],
};

async function publishedStarter(ctx: CampaignContext, pin: ReturnType<typeof exactPin>, item: Equipment) {
  // The enclosing admission holds the campaign write lock. Definitions are shared only inside that campaign.
  const key = `dnd-${pin.packageId}-${pin.version}-${ctx.campaignId}-${item.id}`;
  const { rows } = await ctx.tx.execute<{ id: string }>(sql`SELECT id FROM item_definitions
    WHERE campaign_id=${ctx.campaignId} AND sample_key=${key}`);
  if (rows[0]) return rows[0].id;
  const id = randomUUID();
  const document = itemDocumentSchema.parse({
    ...blankItem(item.title), category: item.slot === 'main-hand' ? 'weapon' : 'armour', rulesPin: pin,
    description: item.description, slots: [item.slot], modifiers: item.modifiers ?? [],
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
  if (!edition || row.version !== dndLevelOneVersion || row.kind !== 'PC') return;
  const profile = readDndLevelOneProfile(row.values);
  if (!profile) return;
  // The personal preview includes the starting armour. The campaign sheet gets the same modifiers from real equipment.
  await ctx.tx.update(characters).set({ values: { ...row.values, 'armour-base': 10, 'armour-bonus': 0 } })
    .where(eq(characters.id, row.id));
  const holder = characterHolder(row.id);
  const pin = exactPin(row);
  for (const item of kit[profile.classId](edition)) {
    const definitionId = await publishedStarter(ctx, pin, item);
    const id = await grantHeld(ctx, holder, definitionId, 1, 1);
    await inventoryCommand(ctx, row.id, randomUUID(), { kind: 'equip', id, slot: item.slot, expectedVersion: 1 });
  }
}
