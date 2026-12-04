import { createHash } from 'node:crypto';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { type CharacterPackagePin, type CharacterState } from '@nri/contracts/characters';
import {
  builtInRulesets,
  canonicalRulesJson,
  compileRuleset,
  defaultRuleValues,
  evaluateRuleFields,
  projectRuleForm,
  type RuleForm,
  type RulesetDefinition,
} from '@nri/contracts/rules';
import { campaignRulesLocks, campaigns, memberships, rulesetProjects, rulesetVersions } from '../../db/schema.js';
import type { Transaction } from '../../security/commandAccess.js';

export type PinColumns = {
  packageId: string;
  version: string;
  formatVersion: number;
  semanticsVersion: number;
  digest: string;
};
export function exactPin(pin: PinColumns): CharacterPackagePin {
  if (pin.formatVersion === 1 && pin.semanticsVersion === 1)
    return {
      packageId: pin.packageId,
      version: pin.version,
      formatVersion: 1,
      semanticsVersion: 1,
      digest: pin.digest,
    };
  if (pin.formatVersion === 2 && pin.semanticsVersion === 2)
    return {
      packageId: pin.packageId,
      version: pin.version,
      formatVersion: 2,
      semanticsVersion: 2,
      digest: pin.digest,
    };
  throw new RulesFault(503, 'PINNED_PACKAGE_UNAVAILABLE');
}
export function publishedPin(definition: RulesetDefinition): CharacterPackagePin {
  return {
    packageId: definition.packageId,
    version: definition.version,
    formatVersion: 2,
    semanticsVersion: 2,
    digest: createHash('sha256').update(canonicalRulesJson(definition)).digest('hex'),
  };
}
export class RulesFault extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly diagnostics?: unknown,
  ) {
    super(code);
  }
}

export const officialVersions = builtInRulesets().map((definition) => ({ definition, pin: publishedPin(definition) }));
export async function publishedPackage(
  tx: Transaction,
  pin: PinColumns,
  access?: { owner: string; allowMember?: boolean },
) {
  const official = officialVersions.find(
    (v) => v.pin.packageId === pin.packageId && v.pin.version === pin.version && v.pin.digest === pin.digest,
  );
  if (official && pin.formatVersion === 2 && pin.semanticsVersion === 2) return official.definition;
  const [entry] = await tx
    .select({
      definition: rulesetVersions.definition,
      owner: rulesetProjects.ownerId,
      archived: rulesetProjects.archived,
    })
    .from(rulesetVersions)
    .innerJoin(rulesetProjects, eq(rulesetProjects.id, rulesetVersions.projectId))
    .where(
      and(
        eq(rulesetProjects.packageId, pin.packageId),
        eq(rulesetVersions.version, pin.version),
        eq(rulesetVersions.digest, pin.digest),
      ),
    )
    .for('share');
  if (!entry || pin.formatVersion !== 2 || pin.semanticsVersion !== 2)
    throw new RulesFault(access ? 404 : 503, access ? 'NOT_FOUND' : 'PINNED_PACKAGE_UNAVAILABLE');
  if (access && (entry.owner !== access.owner || entry.archived)) {
    if (!access.allowMember) throw new RulesFault(404, 'NOT_FOUND');
    // Keep active campaign, membership and exact rules lock valid through template creation.
    const [grant] = await tx
      .select({ id: campaignRulesLocks.campaignId })
      .from(campaigns)
      .innerJoin(memberships, eq(memberships.campaignId, campaigns.id))
      .innerJoin(campaignRulesLocks, eq(campaignRulesLocks.campaignId, campaigns.id))
      .where(
        and(
          isNull(campaigns.archivedAt),
          eq(memberships.userId, access.owner),
          eq(campaignRulesLocks.packageId, pin.packageId),
          eq(campaignRulesLocks.version, pin.version),
          eq(campaignRulesLocks.digest, pin.digest),
        ),
      )
      .orderBy(asc(campaigns.id))
      .limit(1)
      .for('share');
    if (!grant) throw new RulesFault(404, 'NOT_FOUND');
  }
  const compiled = compileRuleset(entry.definition);
  if (!compiled.ok || publishedPin(compiled.value).digest !== pin.digest)
    throw new RulesFault(503, 'PINNED_PACKAGE_UNAVAILABLE');
  return compiled.value;
}

export function visibleForm(form: RuleForm, manager: boolean, editable: boolean) {
  const projected = projectRuleForm(form, manager ? 'manager' : 'owner');
  if (!editable) for (const field of projected.fields) field.editable = false;
  return projected;
}
export function visibleValues(values: CharacterState['values'], form: RuleForm, manager: boolean) {
  const ids = new Set(form.fields.filter((f) => manager || f.read !== 'manager').map((f) => f.id));
  return Object.fromEntries(Object.entries(values).filter(([id]) => ids.has(id)));
}
export function ruleForm(def: RulesetDefinition, id: string) {
  const form = def.forms.find((f) => f.id === id);
  if (!form) throw new RulesFault(422, 'INVALID_CHARACTER_STATE');
  return form;
}
export function startingValues(form: RuleForm, input: CharacterState['values'], manager: boolean) {
  const defaults = defaultRuleValues(form);
  for (const [id, value] of Object.entries(input)) {
    const field = form.fields.find((f) => f.id === id);
    if (!field || field.kind === 'derived' || (!manager && field.read === 'manager'))
      throw new RulesFault(422, 'INVALID_CHARACTER_STATE');
    if ((field.edit === 'readonly' || (!manager && field.edit === 'manager')) && value !== defaults[id])
      throw new RulesFault(403, 'FORBIDDEN');
  }
  return { ...defaults, ...input };
}
export function validateRulesState(def: RulesetDefinition, state: CharacterState, stored: boolean) {
  const result = evaluateRuleFields(def, state.formId, state.values);
  if (!result.ok)
    throw new RulesFault(stored ? 503 : 422, stored ? 'PINNED_PACKAGE_UNAVAILABLE' : 'INVALID_CHARACTER_STATE');
  return { pin: publishedPin(def), state, derived: result.value };
}
