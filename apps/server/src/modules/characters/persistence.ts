import { and, asc, eq, gt, isNull, sql } from 'drizzle-orm';
import type { CharacterDiagnostic, CharacterField, CharacterForm, CharacterPackagePin, CharacterState } from '@nri/contracts/characters';
import type {
  AdjustLinkedCharacterResource, BindTokenCharacter, CharacterPersistenceError, CharacterSheetView, CharacterStarter, UpdateCharacterSheet,
} from '@nri/contracts/character-persistence';
import { db } from '../../db/index.js';
import { auditEvents, campaignRulesLocks, characterAdmissions, characters, characterTemplates, scenes, tokens } from '../../db/schema.js';
import {
  commandSessionIsActive, lockCampaign, lockCampaignRoles, lockCommandSession, type Transaction,
} from '../../security/commandAccess.js';
import { lockOperationReceipt, saveOperationReceipt } from '../../security/operationReceipts.js';
import { characterStarters, loadBuiltInCharacterPackages } from './builtInPackages.js';

export class CharacterRequestError extends Error {
  constructor(readonly status: number, readonly response: CharacterPersistenceError) {
    super(response.error);
  }
}

export function fail(status: number, error: CharacterPersistenceError['error'], diagnostics?: CharacterDiagnostic[]): never {
  throw new CharacterRequestError(status, { error, ...(diagnostics && { diagnostics }) });
}

const builtIns = loadBuiltInCharacterPackages();
if (!builtIns.ok) throw new Error('Built-in character package validation failed');
const catalog = builtIns.value;

type Context = { tx: Transaction; userId: string; campaignId: string | null; manager: boolean; members: ReadonlyMap<string, string> };
type CampaignContext = Context & { campaignId: string; tokenHash: string };
type Page = { cursor?: string | undefined; limit?: number | undefined };
type PinColumns = { [K in keyof CharacterPackagePin]: K extends 'formatVersion' | 'semanticsVersion' ? number : string };
type Template = typeof characterTemplates.$inferSelect;
type Admission = typeof characterAdmissions.$inferSelect;
type Character = typeof characters.$inferSelect;
type RulesLock = typeof campaignRulesLocks.$inferSelect;
type Snapshot = Pick<Template, 'name' | 'formId' | 'values'> & PinColumns;

function pinOf({ packageId, version, formatVersion, semanticsVersion, digest }: PinColumns) {
  return { packageId, version, formatVersion, semanticsVersion, digest };
}

function resolve(pin: PinColumns, stored: boolean) {
  const result = catalog.resolvePin(pinOf(pin));
  if (!result.ok) {
    if (stored) fail(503, 'PINNED_PACKAGE_UNAVAILABLE');
    fail(422, 'INVALID_PACKAGE_PIN', result.diagnostics);
  }
  return result.value;
}

function validate(pin: PinColumns, state: CharacterState, stored: boolean, storedState = stored) {
  const result = resolve(pin, stored).evaluate({ formId: state.formId, values: state.values });
  if (!result.ok) {
    if (storedState) fail(503, 'PINNED_PACKAGE_UNAVAILABLE');
    fail(422, 'INVALID_CHARACTER_STATE', result.diagnostics);
  }
  return result.value;
}

function samePin(left: PinColumns, right: PinColumns) {
  return left.packageId === right.packageId && left.version === right.version &&
    left.formatVersion === right.formatVersion && left.semanticsVersion === right.semanticsVersion &&
    left.digest === right.digest;
}

function visibleCharacter(row: Character, actor: CampaignContext) {
  return actor.manager || (row.ownerUserId === actor.userId && !row.archivedAt);
}

function stamp(row: { revision: number; createdAt: Date; updatedAt: Date }) {
  return { revision: row.revision, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}

function templateCard(row: Template) {
  return { id: row.id, name: row.name, pin: resolve(row, true).pin, ...stamp(row) };
}

function templateView(row: Template) {
  validate(row, row, true);
  return { ...templateCard(row), formId: row.formId, values: row.values };
}

function rulesView(row: RulesLock) {
  return { campaignId: row.campaignId, setByUserId: row.setByUserId, pin: resolve(row, true).pin, ...stamp(row) };
}

function characterCard(row: Character) {
  return { id: row.id, campaignId: row.campaignId, name: row.name, kind: row.kind,
    ownerUserId: row.ownerUserId, archivedAt: row.archivedAt?.toISOString() ?? null, ...stamp(row) };
}

function characterView(row: Character) {
  const sheet = validate(row, row, true);
  return { ...characterCard(row), pin: sheet.pin, ...sheet.state, derived: sheet.derived,
    originTemplateId: row.originTemplateId, admissionId: row.admissionId };
}

function storedForm(row: Character) {
  const form = resolve(row, true).getForm(row.formId);
  if (!form) fail(503, 'PINNED_PACKAGE_UNAVAILABLE');
  return form;
}

function isFieldEditable(field: CharacterField, ctx: CampaignContext) {
  return field.edit === 'owner' || (field.edit === 'manager' && ctx.manager);
}

function formView(form: CharacterForm, canEdit: (field: CharacterField) => boolean): CharacterSheetView['form'] {
  return { ...form, fields: form.fields.map((field) => {
    if (field.kind === 'derived') {
      const { formula: _formula, ...label } = field;
      return { ...label, editable: false };
    }
    return { ...field, editable: canEdit(field) };
  }) };
}

export async function listCharacterStarters(): Promise<{ items: CharacterStarter[] }> {
  return { items: characterStarters.map(({ label, packageId, version, state }) => {
    const entry = catalog.get(packageId, version);
    const form = entry?.getForm(state.formId);
    if (!entry || !form) fail(503, 'PINNED_PACKAGE_UNAVAILABLE');
    return { label, pin: entry.pin, form: formView(form, () => true), values: state.values };
  }) };
}

function admissionCard(row: Admission, characterId: string | null) {
  return { id: row.id, campaignId: row.campaignId, applicantUserId: row.applicantUserId,
    originTemplateId: row.originTemplateId, originTemplateRevision: row.originTemplateRevision,
    name: row.name, pin: resolve(row, true).pin, status: row.status, ...stamp(row),
    decidedAt: row.decidedAt?.toISOString() ?? null, decidedByUserId: row.decidedByUserId,
    decisionReason: row.decisionReason, ...(characterId && { characterId }) };
}

export function personalScope<T>(tokenHash: string, run: (ctx: Context) => Promise<T>) {
  return db.transaction(async (tx) => {
    const session = await lockCommandSession(tx, tokenHash);
    if (!session) fail(401, 'UNAUTHENTICATED');
    return run({ tx, userId: session.userId, campaignId: null, manager: false, members: new Map() });
  });
}

export function campaignScope<T>(
  tokenHash: string, campaignId: string, write: boolean, run: (ctx: CampaignContext) => Promise<T>,
  related: { ownerId?: string | null; admissionId?: string } = {},
) {
  return db.transaction(async (tx) => {
    const session = await lockCommandSession(tx, tokenHash);
    if (!session) fail(401, 'UNAUTHENTICATED');
    if (!await lockCampaign(tx, campaignId, write ? 'update' : 'share')) fail(404, 'NOT_FOUND');

    let relatedUser = related.ownerId;
    if (related.admissionId) {
      // The campaign lock serializes admission changes while we determine which memberships to lock.
      const [locator] = await tx.select({ applicant: characterAdmissions.applicantUserId }).from(characterAdmissions)
        .where(and(eq(characterAdmissions.id, related.admissionId), eq(characterAdmissions.campaignId, campaignId)));
      relatedUser = locator?.applicant;
    }
    const members = await lockCampaignRoles(tx, campaignId, [session.userId, ...(relatedUser ? [relatedUser] : [])]);
    const role = members.get(session.userId);
    if (!role) fail(404, 'NOT_FOUND');
    if (!await commandSessionIsActive(tx, tokenHash)) fail(401, 'UNAUTHENTICATED');
    return run({ tx, userId: session.userId, campaignId, tokenHash, manager: role !== 'PLAYER', members });
  });
}

function requireManager(ctx: CampaignContext) {
  if (!ctx.manager) fail(403, 'FORBIDDEN');
}

async function mutate<T>(
  ctx: Context, key: string, operation: string, payload: unknown, status: number,
  apply: () => Promise<{ id: string; data: T; detail?: string }>, read: (id: string) => Promise<T>,
) {
  const receipt = await lockOperationReceipt(ctx.tx, {
    actorId: ctx.userId, campaignId: ctx.campaignId, operationType: operation, requestId: key,
  }, payload);
  if (receipt.kind === 'conflict') fail(409, 'IDEMPOTENCY_CONFLICT');
  if (receipt.kind === 'invalid') fail(400, 'INVALID_REQUEST');
  if (receipt.kind === 'replay') {
    const id = receipt.resultIds[0];
    if (!id) fail(409, 'RESULT_UNAVAILABLE');
    return { status: 200, data: await read(id) };
  }
  const { id, data, detail = '' } = await apply();
  if (ctx.campaignId) {
    await ctx.tx.insert(auditEvents).values({ campaignId: ctx.campaignId, actorId: ctx.userId, action: operation, targetId: id, detail });
  }
  await saveOperationReceipt(ctx.tx, receipt, [id]);
  return { status, data, id, actorId: ctx.userId };
}

function byRevision(revision: number) {
  return { revision: revision + 1, updatedAt: new Date() };
}

function checkRevision(current: number | null, expected: number | null) {
  if (current !== expected) fail(409, 'REVISION_CONFLICT');
}

function paginate<T extends { id: string }, U>(rows: T[], page: Page, project: (row: T) => U) {
  const limit = page.limit ?? 25;
  return { items: rows.slice(0, limit).map(project), nextCursor: rows.length > limit ? rows[limit - 1]!.id : null };
}

async function getTemplate(ctx: Context, id: string, lock = false) {
  const query = ctx.tx.select().from(characterTemplates)
    .where(and(eq(characterTemplates.id, id), eq(characterTemplates.ownerUserId, ctx.userId)));
  const [row] = await (lock ? query.for('share') : query);
  if (!row) fail(404, 'NOT_FOUND');
  return row;
}

export async function readTemplate(ctx: Context, id: string) {
  return { template: templateView(await getTemplate(ctx, id)) };
}

export async function listTemplates(ctx: Context, page: Page) {
  const rows = await ctx.tx.select().from(characterTemplates)
    .where(and(eq(characterTemplates.ownerUserId, ctx.userId), page.cursor ? gt(characterTemplates.id, page.cursor) : undefined))
    .orderBy(asc(characterTemplates.id)).limit((page.limit ?? 25) + 1);
  return paginate(rows, page, templateCard);
}

export function createTemplate(ctx: Context, key: string, input: { name: string; pin: CharacterPackagePin } & CharacterState) {
  return mutate(ctx, key, 'character.template.create', input, 201, async () => {
    const validated = validate(input.pin, input, false);
    const [row] = await ctx.tx.insert(characterTemplates).values({ ...validated.pin, ...validated.state,
      name: input.name, ownerUserId: ctx.userId }).returning();
    return { id: row!.id, data: { template: templateView(row!) } };
  }, (id) => readTemplate(ctx, id));
}

export async function updateTemplate(ctx: Context, key: string, id: string, input: {
  expectedRevision: number; name?: string | undefined; values?: CharacterState['values'] | undefined;
}) {
  const row = await getTemplate(ctx, id);
  return mutate(ctx, key, 'character.template.update', { id, ...input }, 200, async () => {
    const current = await getTemplate(ctx, id);
    checkRevision(current.revision, input.expectedRevision);
    const values = input.values ?? current.values;
    validate(current, { formId: current.formId, values }, true, input.values === undefined);
    const [updated] = await ctx.tx.update(characterTemplates).set({
      name: input.name ?? current.name, values, ...byRevision(current.revision),
    }).where(and(eq(characterTemplates.id, id), eq(characterTemplates.revision, current.revision))).returning();
    if (!updated) fail(409, 'REVISION_CONFLICT');
    return { id, data: { template: templateView(updated) } };
  }, () => readTemplate(ctx, row.id));
}

async function getRules(ctx: CampaignContext) {
  const [row] = await ctx.tx.select().from(campaignRulesLocks).where(eq(campaignRulesLocks.campaignId, ctx.campaignId));
  return row;
}

async function requireRules(ctx: CampaignContext) {
  const row = await getRules(ctx);
  if (!row) fail(409, 'RULESET_REQUIRED');
  resolve(row, true);
  return row;
}

export async function readRules(ctx: CampaignContext) {
  const row = await getRules(ctx);
  return { rulesLock: row ? rulesView(row) : null };
}

export async function setRules(ctx: CampaignContext, key: string, input: { expectedRevision: number | null; pin: CharacterPackagePin }) {
  requireManager(ctx);
  const existing = await getRules(ctx);
  return mutate(ctx, key, 'character.rules.set', input, existing ? 200 : 201, async () => {
    checkRevision(existing?.revision ?? null, input.expectedRevision);
    resolve(input.pin, false);
    if (existing && samePin(existing, input.pin)) return { id: ctx.campaignId, data: { rulesLock: rulesView(existing) } };
    if (existing) {
      const [assigned] = await ctx.tx.select({ id: characters.id }).from(characters)
        .where(eq(characters.campaignId, ctx.campaignId)).limit(1);
      const [pending] = await ctx.tx.select({ id: characterAdmissions.id }).from(characterAdmissions)
        .where(and(eq(characterAdmissions.campaignId, ctx.campaignId), eq(characterAdmissions.status, 'PENDING'))).limit(1);
      if (assigned || pending) fail(409, 'RULESET_LOCKED');
    }
    const data = { ...input.pin, setByUserId: ctx.userId };
    const [row] = existing
      ? await ctx.tx.update(campaignRulesLocks).set({ ...data, ...byRevision(existing.revision) })
        .where(eq(campaignRulesLocks.campaignId, ctx.campaignId)).returning()
      : await ctx.tx.insert(campaignRulesLocks).values({ ...data, campaignId: ctx.campaignId }).returning();
    return { id: ctx.campaignId, data: { rulesLock: rulesView(row!) } };
  }, async () => {
    const result = await readRules(ctx);
    if (!result.rulesLock) fail(409, 'RESULT_UNAVAILABLE');
    return { rulesLock: result.rulesLock };
  });
}

async function getAdmission(ctx: CampaignContext, id: string) {
  const [row] = await ctx.tx.select().from(characterAdmissions)
    .where(and(eq(characterAdmissions.id, id), eq(characterAdmissions.campaignId, ctx.campaignId),
      ctx.manager ? undefined : eq(characterAdmissions.applicantUserId, ctx.userId)));
  if (!row) fail(404, 'NOT_FOUND');
  return row;
}

function admissionJoin(ctx: CampaignContext) {
  return and(eq(characters.campaignId, characterAdmissions.campaignId), eq(characters.admissionId, characterAdmissions.id),
    ctx.manager ? undefined : and(eq(characters.ownerUserId, ctx.userId), isNull(characters.archivedAt)));
}

export async function readAdmission(ctx: CampaignContext, id: string) {
  const row = await getAdmission(ctx, id);
  validate(row, row, true);
  const [linked] = await ctx.tx.select({ id: characters.id }).from(characterAdmissions).innerJoin(characters, admissionJoin(ctx))
    .where(and(eq(characterAdmissions.id, id), eq(characterAdmissions.campaignId, ctx.campaignId)));
  return { admission: { ...admissionCard(row, linked?.id ?? null), formId: row.formId, values: row.values } };
}

export async function listAdmissions(ctx: CampaignContext, page: Page) {
  const rows = await ctx.tx.select({ row: characterAdmissions, characterId: characters.id }).from(characterAdmissions)
    .leftJoin(characters, admissionJoin(ctx))
    .where(and(eq(characterAdmissions.campaignId, ctx.campaignId),
      ctx.manager ? undefined : eq(characterAdmissions.applicantUserId, ctx.userId),
      page.cursor ? gt(characterAdmissions.id, page.cursor) : undefined))
    .orderBy(asc(characterAdmissions.id)).limit((page.limit ?? 25) + 1);
  return paginate(rows.map((item) => ({ ...item, id: item.row.id })), page, ({ row, characterId }) => admissionCard(row, characterId));
}

export async function createAdmission(ctx: CampaignContext, key: string, input: { templateId: string; expectedTemplateRevision: number }) {
  if (ctx.manager) fail(403, 'FORBIDDEN');
  await getTemplate(ctx, input.templateId);
  return mutate(ctx, key, 'character.admission.create', input, 201, async () => {
    const rules = await requireRules(ctx);
    const template = await getTemplate(ctx, input.templateId, true);
    checkRevision(template.revision, input.expectedTemplateRevision);
    validate(template, template, true);
    if (!samePin(template, rules)) fail(409, 'RULESET_MISMATCH');
    const [row] = await ctx.tx.insert(characterAdmissions).values({
      campaignId: ctx.campaignId, applicantUserId: ctx.userId, originTemplateId: template.id,
      originTemplateRevision: template.revision, ...pinOf(template), name: template.name,
      formId: template.formId, values: template.values,
    }).onConflictDoNothing().returning();
    if (!row) fail(409, 'PENDING_ADMISSION_EXISTS');
    return { id: row.id, data: await readAdmission(ctx, row.id) };
  }, (id) => readAdmission(ctx, id));
}

function decisionFields(status: Exclude<Admission['status'], 'PENDING'>, userId: string,
  reason: NonNullable<Admission['decisionReason']>, time = new Date()) {
  return { status, decidedAt: time, decidedByUserId: userId, decisionReason: reason };
}

async function insertCharacter(ctx: CampaignContext, snapshot: Snapshot, origin?: Admission) {
  const [row] = await ctx.tx.insert(characters).values({
    ...pinOf(snapshot), name: snapshot.name, formId: snapshot.formId, values: snapshot.values,
    campaignId: ctx.campaignId, kind: origin ? 'PC' : 'NPC', ownerUserId: origin?.applicantUserId ?? null,
    originTemplateId: origin?.originTemplateId ?? null, admissionId: origin?.id ?? null,
  }).returning();
  return row!;
}

export async function decideAdmission(ctx: CampaignContext, key: string, id: string, input: {
  expectedRevision: number; decision: 'APPROVE' | 'REJECT' | 'CANCEL';
}) {
  const row = await getAdmission(ctx, id);
  if (input.decision === 'CANCEL' ? row.applicantUserId !== ctx.userId : !ctx.manager) fail(403, 'FORBIDDEN');
  return mutate(ctx, key, 'character.admission.decide', { id, ...input }, 200, async () => {
    checkRevision(row.revision, input.expectedRevision);
    if (row.status !== 'PENDING') fail(409, 'INVALID_TRANSITION');
    const status = input.decision === 'APPROVE' ? 'APPROVED' : input.decision === 'REJECT' ? 'REJECTED' : 'CANCELLED';
    if (status === 'APPROVED') {
      if (!ctx.members.has(row.applicantUserId)) fail(409, 'INVALID_TRANSITION');
      const rules = await requireRules(ctx);
      validate(row, row, true);
      if (!samePin(row, rules)) fail(409, 'RULESET_MISMATCH');
      await insertCharacter(ctx, row, row);
    }
    await ctx.tx.update(characterAdmissions).set({
      ...byRevision(row.revision), ...decisionFields(status, ctx.userId, status === 'CANCELLED' ? 'APPLICANT_CANCELLED' : status),
    }).where(eq(characterAdmissions.id, id));
    return { id, data: await readAdmission(ctx, id), detail: status };
  }, () => readAdmission(ctx, id));
}

async function getCharacter(ctx: CampaignContext, id: string) {
  const [row] = await ctx.tx.select().from(characters).where(and(eq(characters.id, id), eq(characters.campaignId, ctx.campaignId)));
  if (!row || !visibleCharacter(row, ctx)) fail(404, 'NOT_FOUND');
  return row;
}

export async function readCharacter(ctx: CampaignContext, id: string) {
  return { character: characterView(await getCharacter(ctx, id)) };
}

function sheetView(ctx: CampaignContext, row: Character): CharacterSheetView {
  const form = storedForm(row);
  const canEditName = !row.archivedAt;
  return { character: characterView(row), canEditName, form: formView(form, (field) => canEditName && isFieldEditable(field, ctx)) };
}

export async function readCharacterSheet(ctx: CampaignContext, id: string) {
  return sheetView(ctx, await getCharacter(ctx, id));
}

async function writeCharacterSheet(ctx: CampaignContext, row: Character, name: string, values: CharacterState['values']) {
  if (row.archivedAt || row.revision === 2147483647) fail(409, 'INVALID_TRANSITION');
  const sheet = validate(row, { formId: row.formId, values }, true, false);
  const [updated] = await ctx.tx.update(characters).set({ name, values: sheet.state.values, ...byRevision(row.revision) })
    .where(and(eq(characters.id, row.id), eq(characters.campaignId, ctx.campaignId), eq(characters.revision, row.revision))).returning();
  if (!updated) fail(409, 'REVISION_CONFLICT');
  return updated;
}

export async function updateCharacterSheet(ctx: CampaignContext, key: string, id: string, input: UpdateCharacterSheet) {
  const row = await getCharacter(ctx, id);
  return mutate(ctx, key, 'character.sheet.update', { id, ...input }, 200, async () => {
    checkRevision(row.revision, input.expectedRevision);
    if (row.archivedAt) fail(409, 'INVALID_TRANSITION');
    const form = storedForm(row);
    const fields = new Map(form.fields.map((field) => [field.id, field]));
    for (const id of Object.keys(input.values ?? {})) {
      const field = fields.get(id);
      if (!field) fail(422, 'INVALID_CHARACTER_STATE', [{ code: 'UNKNOWN_FIELD', path: ['values', id] }]);
      if (!isFieldEditable(field, ctx)) fail(403, 'FORBIDDEN');
    }

    const updated = await writeCharacterSheet(ctx, row, input.name ?? row.name, { ...row.values, ...input.values });
    return { id, data: { character: characterView(updated) } };
  }, (resultId) => readCharacter(ctx, resultId));
}

async function lockCharacterPlacement(ctx: CampaignContext, tokenId: string, write = false) {
  const [locator] = await ctx.tx.select({ sceneId: tokens.sceneId }).from(tokens).where(eq(tokens.id, tokenId)).limit(1);
  if (!locator) fail(404, 'NOT_FOUND');
  const [scene] = await ctx.tx.select({ id: scenes.id, isActive: scenes.isActive }).from(scenes)
    .where(and(eq(scenes.id, locator.sceneId), eq(scenes.campaignId, ctx.campaignId), isNull(scenes.archivedAt))).for('share').limit(1);
  if (!scene || (!ctx.manager && !scene.isActive)) fail(404, 'NOT_FOUND');
  const [token] = await ctx.tx.select({ id: tokens.id, sceneId: tokens.sceneId, characterId: tokens.characterId, version: tokens.version,
    ownerUserId: tokens.ownerUserId, hidden: tokens.hidden }).from(tokens)
    .where(and(eq(tokens.id, tokenId), eq(tokens.sceneId, scene.id), isNull(tokens.deletedAt))).for(write ? 'no key update' : 'share').limit(1);
  // The scene projector always includes an active, unhidden token owned by this Player.
  if (!token || (!ctx.manager && (token.hidden || token.ownerUserId !== ctx.userId))) fail(404, 'NOT_FOUND');
  if (!await commandSessionIsActive(ctx.tx, ctx.tokenHash)) fail(401, 'UNAUTHENTICATED');
  return token;
}

async function activeCharacter(ctx: CampaignContext, id: string | null) {
  if (!id) return;
  const [row] = await ctx.tx.select().from(characters).where(and(eq(characters.id, id),
    eq(characters.campaignId, ctx.campaignId), isNull(characters.archivedAt)));
  return row && visibleCharacter(row, ctx) ? row : undefined;
}

export async function readCharacterPlacement(ctx: CampaignContext, tokenId: string) {
  const token = await lockCharacterPlacement(ctx, tokenId);
  const row = await activeCharacter(ctx, token.characterId);
  return { tokenVersion: token.version, linked: Boolean(row || (ctx.manager && token.characterId)), sheet: row ? sheetView(ctx, row) : null };
}

export async function bindCharacterPlacement(ctx: CampaignContext, key: string, tokenId: string, input: BindTokenCharacter) {
  requireManager(ctx);
  const token = await lockCharacterPlacement(ctx, tokenId, true);
  const result = await mutate(ctx, key, 'character.token.bind', { tokenId, ...input }, 200, async () => {
    checkRevision(token.version, input.expectedTokenVersion);
    if (token.version === 2147483647) fail(409, 'INVALID_TRANSITION');
    const row = await activeCharacter(ctx, input.characterId);
    if (input.characterId && !row) fail(404, 'NOT_FOUND');
    const [updated] = await ctx.tx.update(tokens).set({ characterId: input.characterId, version: token.version + 1 })
      .where(and(eq(tokens.id, token.id), eq(tokens.version, token.version))).returning({ version: tokens.version });
    if (!updated) fail(409, 'REVISION_CONFLICT');
    return { id: token.id, data: { tokenVersion: updated.version, linked: Boolean(row), sheet: row ? sheetView(ctx, row) : null } };
  }, (id) => readCharacterPlacement(ctx, id));
  return { ...result, sceneId: token.sceneId, previousCharacterId: token.characterId };
}

export async function adjustPlacementResource(ctx: CampaignContext, key: string, tokenId: string, input: AdjustLinkedCharacterResource) {
  const token = await lockCharacterPlacement(ctx, tokenId);
  const row = await activeCharacter(ctx, token.characterId);
  if (!row || row.id !== input.expectedCharacterId) fail(404, 'NOT_FOUND');
  const field = storedForm(row).fields.find((field) => field.id === input.fieldId);
  if (!field || field.kind !== 'resource') fail(422, 'INVALID_CHARACTER_STATE');
  if (!isFieldEditable(field, ctx)) fail(403, 'FORBIDDEN');
  return mutate(ctx, key, 'character.resource.adjust', { tokenId, ...input }, 200, async () => {
    checkRevision(row.revision, input.expectedRevision);
    const current = row.values[field.id];
    if (typeof current !== 'number') fail(503, 'PINNED_PACKAGE_UNAVAILABLE');
    const value = current + input.delta;
    if (value < field.min || value > field.max) fail(409, 'RESOURCE_LIMIT');
    const updated = await writeCharacterSheet(ctx, row, row.name, { ...row.values, [field.id]: value });
    return { id: row.id, data: { tokenVersion: token.version, linked: true, sheet: sheetView(ctx, updated) } };
  }, async (id) => {
    if (id !== row.id) fail(409, 'RESULT_UNAVAILABLE');
    return { tokenVersion: token.version, linked: true, sheet: sheetView(ctx, row) };
  });
}

export async function listCharacters(ctx: CampaignContext, page: Page) {
  const rows = await ctx.tx.select().from(characters).where(and(eq(characters.campaignId, ctx.campaignId),
    ctx.manager ? undefined : and(eq(characters.ownerUserId, ctx.userId), isNull(characters.archivedAt)),
    page.cursor ? gt(characters.id, page.cursor) : undefined)).orderBy(asc(characters.id)).limit((page.limit ?? 25) + 1);
  return paginate(rows, page, characterCard);
}

export function createNpc(ctx: CampaignContext, key: string, input: { name: string } & CharacterState) {
  requireManager(ctx);
  return mutate(ctx, key, 'character.npc.create', input, 201, async () => {
    const rules = await requireRules(ctx);
    const validated = validate(rules, input, true, false);
    const row = await insertCharacter(ctx, { ...validated.pin, ...validated.state, name: input.name });
    return { id: row.id, data: { character: characterView(row) } };
  }, (id) => readCharacter(ctx, id));
}

export async function updateCharacter(ctx: CampaignContext, key: string, id: string, input:
  { expectedRevision: number } & ({ ownerUserId: string | null } | { archived: boolean })) {
  const row = await getCharacter(ctx, id);
  requireManager(ctx);
  const ownerChange = 'ownerUserId' in input;
  const operation = ownerChange ? 'character.owner.set' : 'character.archive.set';
  const result = await mutate(ctx, key, operation, { id, ...input }, 200, async () => {
    checkRevision(row.revision, input.expectedRevision);
    if (ownerChange && (row.kind !== 'PC' || (input.ownerUserId && !ctx.members.has(input.ownerUserId)))) {
      fail(422, 'INVALID_OWNER');
    }
    const patch = ownerChange ? { ownerUserId: input.ownerUserId } : { archivedAt: input.archived ? new Date() : null };
    const [updated] = await ctx.tx.update(characters).set({ ...patch, ...byRevision(row.revision) })
      .where(eq(characters.id, id)).returning();
    return { id, data: { character: characterView(updated!) } };
  }, () => readCharacter(ctx, id));
  return { ...result, previousOwnerId: row.ownerUserId };
}

export async function revokeCampaignCharacterAccess(tx: Transaction, input: {
  campaignId: string; memberId: string; removedByUserId: string;
}) {
  const time = new Date();
  const cancelled = await tx.update(characterAdmissions).set({
    ...decisionFields('CANCELLED', input.removedByUserId, 'MEMBERSHIP_REVOKED', time),
    revision: sql`${characterAdmissions.revision} + 1`, updatedAt: time,
  }).where(and(eq(characterAdmissions.campaignId, input.campaignId),
    eq(characterAdmissions.applicantUserId, input.memberId), eq(characterAdmissions.status, 'PENDING')));
  const unassigned = await tx.update(characters).set({
    ownerUserId: null, revision: sql`${characters.revision} + 1`, updatedAt: time,
  }).where(and(eq(characters.campaignId, input.campaignId), eq(characters.ownerUserId, input.memberId)));
  const ownersCleared = unassigned.rowCount ?? 0;
  const admissionsCancelled = cancelled.rowCount ?? 0;
  if (ownersCleared || admissionsCancelled) {
    await tx.insert(auditEvents).values({ campaignId: input.campaignId, actorId: input.removedByUserId,
      action: 'character.membership.revoked', targetId: input.memberId, detail: JSON.stringify({ ownersCleared, admissionsCancelled }) });
  }
  return { ownersCleared, admissionsCancelled };
}
