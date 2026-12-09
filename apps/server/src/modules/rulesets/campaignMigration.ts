import { createHash, randomUUID } from 'node:crypto';
import { and, asc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { canonicalRulesJson, defaultRuleValues } from '@nri/contracts/rules';
import { itemDocumentSchema, validateItemPolicy } from '@nri/contracts/item-studio';
import {
  applyRulesMigrationSchema, rulesMigrationPlanSchema, rulesMigrationReceiptSchema,
  type RulesMigrationPlan, type RulesMigrationReceipt,
} from '@nri/contracts/rules-migration';
import { campaignRulesLocks, characters, ruleCharacterStates } from '../../db/schema.js';
import { fail, mutate, type CampaignContext } from '../characters/persistence.js';
import { compatibleItemPins, dndUpgrade, dndUpgradeTargets, equalRulesPins } from './dndVersionCompatibility.js';
import { RulesFault, ruleForm, validateRulesState } from './packages.js';

type Apply = z.infer<typeof applyRulesMigrationSchema>;

async function prepare(ctx: CampaignContext, target?: Apply['target'] | string) {
  if (ctx.members.get(ctx.userId) !== 'OWNER') fail(403, 'FORBIDDEN');
  const [lock] = await ctx.tx.select().from(campaignRulesLocks).where(eq(campaignRulesLocks.campaignId, ctx.campaignId));
  const targets = lock ? dndUpgradeTargets(lock).map(entry => entry.pin) : [];
  const upgrade = lock && dndUpgrade(lock, target);
  if (!lock || !upgrade) {
    if (target) throw new RulesFault(409, 'RULESET_MIGRATION_UNAVAILABLE');
    return { plan: null, converted: [], targets } as const;
  }

  const { from, to, path } = upgrade;
  const sheets = await ctx.tx.select({ sheet: characters, states: ruleCharacterStates.states })
    .from(characters).leftJoin(ruleCharacterStates, eq(ruleCharacterStates.characterId, characters.id))
    .where(and(eq(characters.campaignId, ctx.campaignId), eq(characters.managedCampaignPinId, ctx.campaignId)))
    .orderBy(asc(characters.id));
  const { rows: inventory } = await ctx.tx.execute<{ id: string; version: number; document: unknown }>(sql`
    SELECT i.id, i.version, r.document FROM item_instances i
    JOIN item_revisions r ON r.definition_id = i.definition_id AND r.revision = i.definition_revision
    WHERE i.campaign_id = ${ctx.campaignId} ORDER BY i.id`);
  const { rows: [pending] } = await ctx.tx.execute<{
    admissions: number; actions: number; concentration: string[];
  }>(sql`
    SELECT
      (SELECT count(*)::int FROM character_admissions WHERE campaign_id = ${ctx.campaignId} AND status = 'PENDING') AS admissions,
      (SELECT count(*)::int FROM rule_runs r JOIN characters c ON c.id = r.character_id
        WHERE r.campaign_id = ${ctx.campaignId} AND c.managed_campaign_pin_id = ${ctx.campaignId}
          AND c.archived_at IS NULL AND (
           (r.status = 'pending' AND r.expected_revision = c.revision)
           OR r.record->'hitDamage'->>'status' = 'proposed'
          )) AS actions,
      ARRAY(SELECT d.character_id::text FROM dnd_concentration d JOIN characters c ON c.id = d.character_id
        WHERE c.managed_campaign_pin_id = ${ctx.campaignId} ORDER BY d.character_id) AS concentration`);
  const concentrating = new Set(pending?.concentration ?? []);
  const blockers: RulesMigrationPlan['blockers'] = [];
  if (pending?.admissions) blockers.push({ code: 'PENDING_ADMISSIONS', count: pending.admissions });
  if (pending?.actions) blockers.push({ code: 'UNRESOLVED_ACTIONS', count: pending.actions });

  const converted = sheets.map(({ sheet, states }) => {
    try {
      if (!equalRulesPins(sheet, from.pin) || sheet.revision >= 2147483647 ||
          states?.some(state => !to.definition.states.some(next => next.id === state))) return null;
      let values = sheet.values;
      let before = validateRulesState(from.definition, sheet, true).derived;
      for (const stage of path) {
        const form = ruleForm(stage.definition, sheet.formId);
        values = { ...defaultRuleValues(form), ...values };
        const after = validateRulesState(stage.definition, { formId: sheet.formId, values }, false).derived;
        if (Object.entries(before).some(([field, value]) => after[field] !== value)) return null;
        before = after;
      }
      return { id: sheet.id, revision: sheet.revision, values };
    } catch (error) {
      // Unavailable fields and malformed stored values must fail closed with a readable plan.
      if (!(error instanceof Error) || !['PINNED_PACKAGE_UNAVAILABLE', 'INVALID_CHARACTER_STATE'].includes(error.message)) throw error;
      return null;
    }
  });
  const invalidSheets = converted.filter(sheet => !sheet).length;
  if (invalidSheets) blockers.push({ code: 'INCOMPATIBLE_SHEET', count: invalidSheets });
  const itemPins = compatibleItemPins(to.pin);
  const invalidItems = inventory.filter(({ document }) => {
    const item = itemDocumentSchema.safeParse(document);
    if (!item.success) return true;
    const pin = item.data.rulesPin;
    return pin && !itemPins.some(candidate => equalRulesPins(candidate, pin)) ||
      !validateItemPolicy(item.data, pin ? to.definition : null);
  }).length;
  if (invalidItems) blockers.push({ code: 'INCOMPATIBLE_ITEM', count: invalidItems });

  const fingerprint = createHash('sha256').update(canonicalRulesJson({
    campaignId: ctx.campaignId, current: from.pin, target: to.pin, revision: lock.revision, blockers,
    sheets: sheets.map(({ sheet, states }) => [sheet.id, sheet.revision, sheet.values, states]),
    items: inventory.map(({ id, version }) => [id, version]), concentration: pending?.concentration ?? [],
  })).digest('hex');
  const plan = rulesMigrationPlanSchema.parse({
    current: from.pin, target: to.pin, lockRevision: lock.revision, fingerprint,
    changes: path.flatMap(stage => [...stage.changes]), stages: path.map(stage => stage.pin),
    characters: sheets.map(({ sheet, states }) => ({
      id: sheet.id, name: sheet.name, revision: sheet.revision, archived: Boolean(sheet.archivedAt),
      level: typeof sheet.values.level === 'number' && Number.isInteger(sheet.values.level) &&
        sheet.values.level >= 1 && sheet.values.level <= 20 ? sheet.values.level : null,
      activeEffects: (states?.length ?? 0) + Number(concentrating.has(sheet.id)),
    })),
    items: inventory.length, blockers,
  });
  return { plan, converted, targets };
}

export async function previewRulesMigration(ctx: CampaignContext, targetVersion?: string) {
  const { plan, targets } = await prepare(ctx, targetVersion);
  return { plan, targets };
}

export function applyRulesMigration(ctx: CampaignContext, key: string, input: Apply) {
  if (ctx.members.get(ctx.userId) !== 'OWNER') fail(403, 'FORBIDDEN');
  return mutate<RulesMigrationReceipt>(ctx, key, 'campaign.rules.migrate', input, 200, async () => {
    const prepared = await prepare(ctx, input.target);
    const { plan, converted } = prepared;
    if (!plan) throw new RulesFault(409, 'RULESET_MIGRATION_UNAVAILABLE');
    if (plan.fingerprint !== input.fingerprint) throw new RulesFault(409, 'RULESET_MIGRATION_STALE');
    if (plan.blockers.length || plan.lockRevision >= 2147483647) throw new RulesFault(409, 'RULESET_MIGRATION_BLOCKED');

    const now = new Date();
    const revision = plan.lockRevision + 1;
    await ctx.tx.execute(sql`SET CONSTRAINTS characters_campaign_exact_pin_fk DEFERRED`);
    const changed = await ctx.tx.update(campaignRulesLocks)
      .set({ ...plan.target, revision, updatedAt: now, setByUserId: ctx.userId })
      .where(and(eq(campaignRulesLocks.campaignId, ctx.campaignId), eq(campaignRulesLocks.revision, plan.lockRevision)))
      .returning({ campaignId: campaignRulesLocks.campaignId });
    if (!changed.length) throw new RulesFault(409, 'RULESET_MIGRATION_STALE');
    for (const sheet of converted) {
      if (!sheet) throw new RulesFault(409, 'RULESET_MIGRATION_BLOCKED');
      const updated = await ctx.tx.update(characters)
        .set({ ...plan.target, values: sheet.values, revision: sheet.revision + 1, updatedAt: now })
        .where(and(eq(characters.campaignId, ctx.campaignId), eq(characters.id, sheet.id), eq(characters.revision, sheet.revision)))
        .returning({ id: characters.id });
      if (!updated.length) throw new RulesFault(409, 'RULESET_MIGRATION_STALE');
    }
    await ctx.tx.execute(sql`SET CONSTRAINTS characters_campaign_exact_pin_fk IMMEDIATE`);
    const id = randomUUID();
    const data = rulesMigrationReceiptSchema.parse({ id, plan, revision, appliedAt: now.toISOString() });
    await ctx.tx.execute(sql`INSERT INTO campaign_rules_migrations (id, campaign_id, revision, receipt)
      VALUES (${id}, ${ctx.campaignId}, ${revision}, ${JSON.stringify(data)}::jsonb)`);
    return { id, data, detail: fromTo(plan) };
  }, async (id) => {
    const { rows: [record] } = await ctx.tx.execute<{ receipt: unknown }>(sql`
      SELECT receipt FROM campaign_rules_migrations WHERE id = ${id} AND campaign_id = ${ctx.campaignId}`);
    if (!record) fail(409, 'RESULT_UNAVAILABLE');
    return rulesMigrationReceiptSchema.parse(record.receipt);
  });
}

function fromTo({ current, target }: RulesMigrationPlan) {
  return current.packageId + '@' + current.version + ' → ' + target.version;
}
