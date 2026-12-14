import { exactPin, officialVersions, publishedPin, publishedPackage, ruleForm, startingValues, validateRulesState, visibleForm, visibleValues } from '../rulesets/packages.js';
import { defaultRuleValues } from '@nri/contracts/rules';
import { readDndLevelOneProfile } from '@nri/contracts/dnd-level-one';
import { dndEditionForPackage, hasExpandedDndRules, isDndLevelOnePackageVersion } from '@nri/contracts/dnd';
import { and, asc, eq, gt, isNotNull, isNull, notInArray, sql } from 'drizzle-orm';
import type { CharacterDiagnostic, CharacterField, CharacterForm, CharacterPackagePin, CharacterState } from '@nri/contracts/characters';
import type {
  AdjustLinkedCharacterResource, BindTokenCharacter, CharacterPersistenceError, CharacterSheetView, CharacterStarter, UpdateCharacterSheet,
} from '@nri/contracts/character-persistence';
import { db } from '../../db/index.js';
import { auditEvents, campaignRulesLocks, rulesetProjects, rulesetVersions, characterAdmissions, characters, characterTemplates, scenes, tokens } from '../../db/schema.js';
import {
  commandSessionIsActive, lockCampaign, lockCampaignRoles, lockCommandSession, type Transaction,
} from '../../security/commandAccess.js';
import { lockOperationReceipt, saveOperationReceipt } from '../../security/operationReceipts.js';
import { characterStarters, loadBuiltInCharacterPackages,manualSheet } from './builtInPackages.js';
import {effectiveRuleValues} from '../inventory/effective.js';
import { issueDndLevelOneStartingEquipment } from '../rulesets/dndStarterEquipment.js';
import { endConcentration } from '../rulesets/dndConcentrationState.js';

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

export type Context = { tx: Transaction; userId: string; campaignId: string | null; manager: boolean; members: ReadonlyMap<string, string> };
export type CampaignContext = Context & { campaignId: string; tokenHash: string };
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

export async function assertSelectablePin(tx:Transaction,userId:string,pin:PinColumns,allowMember=false) {
  if(pin.formatVersion===2) await publishedPackage(tx,pin,{owner:userId,allowMember});
  else resolve(pin,false);
}

async function validate(ctx:Context,pin:PinColumns,state:CharacterState,stored:boolean,storedState=stored) {
  if(pin.formatVersion===2) {
    const def=await publishedPackage(ctx.tx,pin);
    return validateRulesState(def,{formId:state.formId,values:state.values},storedState);
  }
  const result = resolve(pin, stored).evaluate({ formId: state.formId, values: state.values });
  if (!result.ok) {
    if (storedState) fail(503, 'PINNED_PACKAGE_UNAVAILABLE');
    fail(422, 'INVALID_CHARACTER_STATE', result.diagnostics);
  }
  return result.value;
}

async function projectValues(ctx:Context,pin:PinColumns,state:CharacterState,values=state.values) {
  if(pin.formatVersion!==2) return values;
  const form=ruleForm(await publishedPackage(ctx.tx,pin),state.formId);
  return visibleValues(values,form,ctx.manager);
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
  const classId = readDndLevelOneProfile(row.values)?.classId;
  const level = typeof row.values.level === 'number' && row.values.level >= 1 && row.values.level <= 20 ? row.values.level : undefined;
  return { id: row.id, name: row.name, pin: (row.formatVersion===2 ? exactPin(row) : resolve(row, true).pin),
    archivedAt: row.archivedAt?.toISOString() ?? null, ...(classId && { classId }), ...(level && { level }), ...stamp(row) };
}

async function templateView(ctx:Context,row: Template) {
  const evaluated = await validate(ctx, row, row, true);
  const derived = await projectValues(ctx, row, row, evaluated.derived);
  return { ...templateCard(row), formId: row.formId, values: await projectValues(ctx, row, row),
    derived: Object.fromEntries(Object.entries(derived).filter((entry): entry is [string, number] => typeof entry[1] === 'number')) };
}

function rulesView(row: RulesLock) {
  return { campaignId: row.campaignId, setByUserId: row.setByUserId, pin: (row.formatVersion===2 ? exactPin(row) : resolve(row, true).pin), ...stamp(row) };
}

function characterCard(row: Character) {
  return { id: row.id, campaignId: row.campaignId, name: row.name, kind: row.kind,
    ownerUserId: row.ownerUserId, archivedAt: row.archivedAt?.toISOString() ?? null, ...stamp(row) };
}

async function characterView(ctx:CampaignContext,row: Character) {
  const sheet = await validate(ctx,row, row, true);
  const values=await projectValues(ctx,row,sheet.state);
  let derived=sheet.derived;
  if(row.formatVersion===2) {
    const rules=await publishedPackage(ctx.tx,row);
    const effective=await effectiveRuleValues(ctx.tx,row,ruleForm(rules,row.formId));
    if(effective!==row.values) derived=validateRulesState(rules,{formId:row.formId,values:effective},true).derived;
  }
  const visible=await projectValues(ctx,row,sheet.state,derived);
  derived=Object.fromEntries(Object.entries(derived).filter(([id])=>Object.hasOwn(visible,id)));
  return { ...characterCard(row), pin: sheet.pin, formId:row.formId,values,derived,
    originTemplateId: row.originTemplateId, admissionId: row.admissionId };
}

async function storedForm(ctx:CampaignContext,row: Character) {
  if(row.formatVersion===2) return visibleForm(ruleForm(await publishedPackage(ctx.tx,row),row.formId),ctx.manager,!row.archivedAt);
  const form = resolve(row, true).getForm(row.formId);
  if (!form) fail(503, 'PINNED_PACKAGE_UNAVAILABLE');
  return formView(form,f=>!row.archivedAt && isFieldEditable(f,ctx));
}

function isFieldEditable(field: Pick<CharacterField,'edit'>, ctx: CampaignContext) {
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
    name: row.name, pin: (row.formatVersion===2 ? exactPin(row) : resolve(row, true).pin), status: row.status, ...stamp(row),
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

export async function mutate<T>(
  ctx: Context, key: string, operation: string, payload: unknown, status: number,
  apply: () => Promise<{ id: string; data: T; detail?: string; receiptRef?: string }>, read: (id: string, receiptRef?: string) => Promise<T>,
) {
  const receipt = await lockOperationReceipt(ctx.tx, {
    actorId: ctx.userId, campaignId: ctx.campaignId, operationType: operation, requestId: key,
  }, payload);
  if (receipt.kind === 'conflict') fail(409, 'IDEMPOTENCY_CONFLICT');
  if (receipt.kind === 'invalid') fail(400, 'INVALID_REQUEST');
  if (receipt.kind === 'replay') {
    const id = receipt.resultIds[0];
    if (!id) fail(409, 'RESULT_UNAVAILABLE');
    return { status: 200, data: await read(id,receipt.resultIds[1]) };
  }
  const { id, data, detail = '', receiptRef } = await apply();
  if (ctx.campaignId) {
    await ctx.tx.insert(auditEvents).values({ campaignId: ctx.campaignId, actorId: ctx.userId, action: operation, targetId: id, detail });
  }
  await saveOperationReceipt(ctx.tx, receipt, receiptRef ? [id,receiptRef] : [id]);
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

export async function getTemplate(ctx: Context, id: string, lock: boolean | 'update' = false) {
  const query = ctx.tx.select().from(characterTemplates)
    .where(and(eq(characterTemplates.id, id), eq(characterTemplates.ownerUserId, ctx.userId)));
  const [row] = await (lock ? query.for(lock === 'update' ? 'update' : 'share') : query);
  if (!row) fail(404, 'NOT_FOUND');
  return row;
}

export async function readTemplate(ctx: Context, id: string) {
  return { template: await templateView(ctx,await getTemplate(ctx, id)) };
}

export async function listTemplates(ctx: Context, page: Page & { archived?: 'yes' | 'no' | undefined; search?: string | undefined; edition?: '2014' | '2024' | 'other' | undefined }) {
  const dndIds = ['everdoor.dnd-2014', 'everdoor.dnd-2024'];
  const rows = await ctx.tx.select({ row: characterTemplates,
    portrait: sql<string | null>`(select portrait from character_template_profiles where template_id=${characterTemplates.id})`,
  }).from(characterTemplates)
    .where(and(eq(characterTemplates.ownerUserId, ctx.userId), page.cursor ? gt(characterTemplates.id, page.cursor) : undefined,
      page.archived === 'yes' ? isNotNull(characterTemplates.archivedAt) : isNull(characterTemplates.archivedAt),
      page.search ? sql`position(lower(${page.search}) in lower(${characterTemplates.name})) > 0` : undefined,
      page.edition === 'other' ? notInArray(characterTemplates.packageId, dndIds)
        : page.edition ? eq(characterTemplates.packageId, 'everdoor.dnd-' + page.edition) : undefined))
    .orderBy(asc(characterTemplates.id)).limit((page.limit ?? 25) + 1);
  return paginate(rows.map(item => ({ ...item, id: item.row.id })), page, ({ row, portrait }) => ({ ...templateCard(row), portrait }));
}

export async function insertTemplate(ctx: Context, input: { name: string; pin: CharacterPackagePin } & CharacterState, fromBuilder = false) {
  await assertSelectablePin(ctx.tx, ctx.userId, input.pin, true);
  const values = input.pin.formatVersion === 2 && !fromBuilder
    ? startingValues(ruleForm(await publishedPackage(ctx.tx, input.pin), input.formId), input.values, false)
    : input.values;
  const validated = await validate(ctx, input.pin, { ...input, values }, false);
  const [row] = await ctx.tx.insert(characterTemplates).values({ ...validated.pin, ...validated.state,
    name: input.name, ownerUserId: ctx.userId }).returning();
  return row!;
}

export function createTemplate(ctx: Context, key: string, input: { name: string; pin: CharacterPackagePin } & CharacterState) {
  if (['everdoor.dnd-2014', 'everdoor.dnd-2024'].includes(input.pin.packageId) && isDndLevelOnePackageVersion(input.pin.version)) {
    fail(422, 'INVALID_CHARACTER_STATE');
  }
  return mutate(ctx, key, 'character.template.create', input, 201, async () => {
    const row = await insertTemplate(ctx, input);
    return { id: row.id, data: { template: await templateView(ctx, row) } };
  }, (id) => readTemplate(ctx, id));
}

export async function updateTemplate(ctx: Context, key: string, id: string, input: {
  expectedRevision: number; name?: string | undefined; values?: CharacterState['values'] | undefined;
}) {
  const row = await getTemplate(ctx, id);
  return mutate(ctx, key, 'character.template.update', { id, ...input }, 200, async () => {
    const current = await getTemplate(ctx, id);
    checkRevision(current.revision, input.expectedRevision);
    if (current.archivedAt) fail(409, 'INVALID_TRANSITION');
    let values=input.values ?? current.values;
    if(input.values && current.formatVersion===2) {
      const form=ruleForm(await publishedPackage(ctx.tx,current),current.formId);
      for(const [id,value] of Object.entries(input.values)) {
        const f=form.fields.find(f=>f.id===id);
        if(!f || f.read==='manager' || (f.edit!=='owner' && current.values[id]!==value)) fail(403,'FORBIDDEN');
      }
      values={...current.values,...input.values};
    }
    await validate(ctx,current,{formId:current.formId,values},true,input.values===undefined);
    const [updated] = await ctx.tx.update(characterTemplates).set({
      name: input.name ?? current.name, values, ...byRevision(current.revision),
    }).where(and(eq(characterTemplates.id, id), eq(characterTemplates.revision, current.revision))).returning();
    if (!updated) fail(409, 'REVISION_CONFLICT');
    return { id, data: { template: await templateView(ctx,updated) } };
  }, () => readTemplate(ctx, row.id));
}

export function setTemplateArchive(ctx: Context, key: string, id: string, input: { expectedRevision: number; archived: boolean }) {
  return mutate(ctx, key, 'character.template.archive', { id, ...input }, 200, async () => {
    const current = await getTemplate(ctx, id, 'update');
    checkRevision(current.revision, input.expectedRevision);
    if (Boolean(current.archivedAt) !== input.archived) {
      await ctx.tx.update(characterTemplates).set({ ...byRevision(current.revision), archivedAt: input.archived ? new Date() : null })
        .where(and(eq(characterTemplates.id, id), eq(characterTemplates.ownerUserId, ctx.userId)));
    }
    return { id, data: await readTemplate(ctx, id) };
  }, (resultId) => readTemplate(ctx, resultId));
}

export function copyTemplate(ctx: Context, key: string, id: string, expectedRevision: number) {
  return mutate(ctx, key, 'character.template.copy', { id, expectedRevision }, 201, async () => {
    const source = await getTemplate(ctx, id, true);
    checkRevision(source.revision, expectedRevision);
    const [copy] = await ctx.tx.insert(characterTemplates).values({ ...pinOf(source), name: source.name,
      formId: source.formId, values: source.values, ownerUserId: ctx.userId }).returning();
    await ctx.tx.execute(sql`insert into character_template_profiles(template_id, revision, biography, portrait, token_image, columns)
      select ${copy!.id}, 1, biography, portrait, token_image, columns from character_template_profiles where template_id=${id}`);
    return { id: copy!.id, data: await readTemplate(ctx, copy!.id) };
  }, (copyId) => readTemplate(ctx, copyId));
}

async function getRules(ctx: CampaignContext) {
  const [row] = await ctx.tx.select().from(campaignRulesLocks).where(eq(campaignRulesLocks.campaignId, ctx.campaignId));
  return row;
}

async function requireRules(ctx: CampaignContext) {
  const row = await getRules(ctx);
  if (!row) fail(409, 'RULESET_REQUIRED');
  if(row.formatVersion===2) await publishedPackage(ctx.tx,row);
  else resolve(row,true);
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
    await assertSelectablePin(ctx.tx,ctx.userId,input.pin);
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
  await validate(ctx,row,row,true);
  const [linked] = await ctx.tx.select({ id: characters.id }).from(characterAdmissions).innerJoin(characters, admissionJoin(ctx))
    .where(and(eq(characterAdmissions.id, id), eq(characterAdmissions.campaignId, ctx.campaignId)));
  return { admission: { ...admissionCard(row, linked?.id ?? null), formId: row.formId, values: await projectValues(ctx,row,row) } };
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
    if (template.archivedAt) fail(409, 'INVALID_TRANSITION');
    await validate(ctx,template,template,true);
    if (!samePin(template, rules)) fail(409, 'RULESET_MISMATCH');
    const [row] = await ctx.tx.insert(characterAdmissions).values({
      campaignId: ctx.campaignId, applicantUserId: ctx.userId, originTemplateId: template.id,
      originTemplateRevision: template.revision, ...pinOf(template), name: template.name,
      formId: template.formId, values: template.values,
    }).onConflictDoNothing().returning();
    if (!row) fail(409, 'PENDING_ADMISSION_EXISTS');
    await ctx.tx.execute(sql`insert into character_admission_profiles(admission_id, biography, portrait, token_image, columns)
      select ${row.id}, biography, portrait, token_image, columns from character_template_profiles where template_id=${template.id}`);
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
      await validate(ctx,row,row,true);
      if (!samePin(row, rules)) fail(409, 'RULESET_MISMATCH');
      const character = await insertCharacter(ctx, row, row);
      await ctx.tx.execute(sql`insert into character_sheet_profiles(character_id, revision, biography, portrait, token_image, columns)
        select ${character.id}, 1, biography, portrait, token_image, columns from character_admission_profiles where admission_id=${row.id}`);
      await issueDndLevelOneStartingEquipment(ctx, character);
    }
    await ctx.tx.update(characterAdmissions).set({
      ...byRevision(row.revision), ...decisionFields(status, ctx.userId, status === 'CANCELLED' ? 'APPLICANT_CANCELLED' : status),
    }).where(eq(characterAdmissions.id, id));
    return { id, data: await readAdmission(ctx, id), detail: status };
  }, () => readAdmission(ctx, id));
}

export async function getCharacter(ctx: CampaignContext, id: string) {
  const [row] = await ctx.tx.select().from(characters).where(and(eq(characters.id, id), eq(characters.campaignId, ctx.campaignId)));
  if (!row || !visibleCharacter(row, ctx)) fail(404, 'NOT_FOUND');
  return row;
}

export async function readCharacter(ctx: CampaignContext, id: string) {
  return { character: await characterView(ctx,await getCharacter(ctx, id)) };
}

async function sheetView(ctx: CampaignContext, row: Character): Promise<CharacterSheetView> {
  const form = await storedForm(ctx,row);
  const canEditName = !row.archivedAt;
  return { character: await characterView(ctx,row), canEditName, form };
}

export async function readCharacterSheet(ctx: CampaignContext, id: string) {
  return sheetView(ctx, await getCharacter(ctx, id));
}

async function writeCharacterSheet(ctx: CampaignContext, row: Character, name: string, values: CharacterState['values']) {
  if (row.archivedAt || row.revision === 2147483647) fail(409, 'INVALID_TRANSITION');
  const sheet = await validate(ctx,row, { formId:row.formId,values }, true,false);
  const [updated] = await ctx.tx.update(characters).set({ name, values: sheet.state.values, ...byRevision(row.revision) })
    .where(and(eq(characters.id, row.id), eq(characters.campaignId, ctx.campaignId), eq(characters.revision, row.revision))).returning();
  if (!updated) fail(409, 'REVISION_CONFLICT');
  if (row.values['hit-points'] !== 0 && updated.values['hit-points'] === 0 &&
      hasExpandedDndRules(updated.version) && dndEditionForPackage(updated)) {
    await endConcentration(ctx.tx, updated.id);
  }
  return updated;
}

export async function updateCharacterSheet(ctx: CampaignContext, key: string, id: string, input: UpdateCharacterSheet) {
  const row = await getCharacter(ctx, id);
  return mutate(ctx, key, 'character.sheet.update', { id, ...input }, 200, async () => {
    checkRevision(row.revision, input.expectedRevision);
    if (row.archivedAt) fail(409, 'INVALID_TRANSITION');
    const form = await storedForm(ctx,row);
    const fields = new Map(form.fields.map((field) => [field.id, field]));
    for (const id of Object.keys(input.values ?? {})) {
      const field = fields.get(id);
      if (!field) fail(422, 'INVALID_CHARACTER_STATE', [{ code: 'UNKNOWN_FIELD', path: ['values', id] }]);
      if (!isFieldEditable(field, ctx)) fail(403, 'FORBIDDEN');
    }

    const updated = await writeCharacterSheet(ctx, row, input.name ?? row.name, { ...row.values, ...input.values });
    return { id, data: { character: await characterView(ctx,updated) } };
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
  return { tokenVersion: token.version, linked: Boolean(row || (ctx.manager && token.characterId)), sheet: row ? await sheetView(ctx, row) : null };
}

export async function bindCharacterPlacement(ctx: CampaignContext, key: string, tokenId: string, input: BindTokenCharacter) {
  requireManager(ctx);
  const token = await lockCharacterPlacement(ctx, tokenId, true);
  const result = await mutate(ctx, key, 'character.token.bind', { tokenId, ...input }, 200, async () => {
    checkRevision(token.version, input.expectedTokenVersion);
    if (token.version === 2147483647) fail(409, 'INVALID_TRANSITION');
    const row = await activeCharacter(ctx, input.characterId);
    if (input.characterId && !row) fail(404, 'NOT_FOUND');
    if (row?.kind==='NPC' && token.ownerUserId) fail(409, 'INVALID_TRANSITION');
    const [updated] = await ctx.tx.update(tokens).set({ characterId: input.characterId,manualCharacter:row?.packageId===manualSheet.pin.packageId, version: token.version + 1 })
      .where(and(eq(tokens.id, token.id), eq(tokens.version, token.version))).returning({ version: tokens.version });
    if (!updated) fail(409, 'REVISION_CONFLICT');
    return { id: token.id, data: { tokenVersion: updated.version, linked: Boolean(row), sheet: row ? await sheetView(ctx, row) : null } };
  }, (id) => readCharacterPlacement(ctx, id));
  return { ...result, sceneId: token.sceneId, previousCharacterId: token.characterId };
}

export async function adjustPlacementResource(ctx: CampaignContext, key: string, tokenId: string, input: AdjustLinkedCharacterResource) {
  const token = await lockCharacterPlacement(ctx, tokenId);
  const row = await activeCharacter(ctx, token.characterId);
  if (!row || row.id !== input.expectedCharacterId) fail(404, 'NOT_FOUND');
  const field = (await storedForm(ctx,row)).fields.find((field) => field.id === input.fieldId);
  if (!field || field.kind !== 'resource') fail(422, 'INVALID_CHARACTER_STATE');
  if (!isFieldEditable(field, ctx)) fail(403, 'FORBIDDEN');
  return mutate(ctx, key, 'character.resource.adjust', { tokenId, ...input }, 200, async () => {
    checkRevision(row.revision, input.expectedRevision);
    const current = row.values[field.id];
    if (typeof current !== 'number') fail(503, 'PINNED_PACKAGE_UNAVAILABLE');
    const value = current + input.delta;
    if (value < field.min || value > field.max) fail(409, 'RESOURCE_LIMIT');
    const updated = await writeCharacterSheet(ctx, row, row.name, { ...row.values, [field.id]: value });
    return { id: row.id, data: { tokenVersion: token.version, linked: true, sheet: await sheetView(ctx,updated) } };
  }, async (id) => {
    if (id !== row.id) fail(409, 'RESULT_UNAVAILABLE');
    return { tokenVersion: token.version, linked: true, sheet: await sheetView(ctx,row) };
  });
}

export async function listCharacters(ctx: CampaignContext, page: Page, sourceId?: string) {
  const source = sourceId ? await getCharacter(ctx, sourceId) : undefined;
  if (source && (source.archivedAt || source.formatVersion !== 2)) return { items: [], nextCursor: null };
  const rows = await ctx.tx.select().from(characters).where(and(eq(characters.campaignId, ctx.campaignId),
    ctx.manager ? undefined : and(eq(characters.ownerUserId, ctx.userId), isNull(characters.archivedAt)),
    source ? and(isNull(characters.archivedAt), eq(characters.digest, source.digest), eq(characters.formId, source.formId)) : undefined,
    page.cursor ? gt(characters.id, page.cursor) : undefined)).orderBy(asc(characters.id)).limit((page.limit ?? 25) + 1);
  return paginate(rows, page, characterCard);
}

export function createNpc(ctx: CampaignContext, key: string, input: { name: string } & CharacterState) {
  requireManager(ctx);
  return mutate(ctx, key, 'character.npc.create', input, 201, async () => {
    const rules = await requireRules(ctx);
    const values=rules.formatVersion===2 ? startingValues(ruleForm(await publishedPackage(ctx.tx,rules),input.formId),input.values,true) : input.values;
    const validated=await validate(ctx,rules,{...input,values},true,false);
    const row = await insertCharacter(ctx, { ...validated.pin, ...validated.state, name: input.name });
    return { id: row.id, data: { character: await characterView(ctx,row) } };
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
    if (!ownerChange && input.archived && hasExpandedDndRules(row.version) && dndEditionForPackage(row)) {
      await endConcentration(ctx.tx, row.id);
    }
    return { id, data: { character: await characterView(ctx,updated!) } };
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

function startersFor(definition:typeof officialVersions[number]['definition']):CharacterStarter[] {
  return definition.forms.map(form=>({label:definition.name,pin:publishedPin(definition),
    form:visibleForm(form,false,true),values:visibleValues(defaultRuleValues(form),form,false)}));
}
export async function personalStarters(ctx:Context):Promise<{items:CharacterStarter[]}> {
  const personal=await ctx.tx.select({definition:rulesetVersions.definition}).from(rulesetVersions)
    .innerJoin(rulesetProjects,eq(rulesetProjects.id,rulesetVersions.projectId))
    .where(and(eq(rulesetProjects.ownerId,ctx.userId),eq(rulesetProjects.archived,false)))
    .orderBy(asc(rulesetProjects.id),asc(rulesetVersions.publishedAt));
  return {items:[...(await listCharacterStarters()).items,...officialVersions.flatMap(v=>startersFor(v.definition)),
    ...personal.flatMap(v=>startersFor(v.definition))]};
}
export async function campaignStarters(ctx:CampaignContext):Promise<{items:CharacterStarter[]}> {
  const {items}=await personalStarters(ctx);
  const lock=await getRules(ctx);
  if(lock?.formatVersion===2 && !items.some(i=>samePin(i.pin,lock))) items.push(...startersFor(await publishedPackage(ctx.tx,lock)));
  return {items};
}
