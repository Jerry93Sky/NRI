import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import { randomInt } from 'node:crypto';
import {
  characterAbilityRollSchema, characterAbilityRollTotals, characterDraftContentSchema, characterDraftResponses,
  characterPersistenceResponses, createCharacterTemplateSchema, finishCharacterDraftSchema, readDndDraftCreation,
  updateCharacterDraftSchema, type CharacterAbilityRoll, type CharacterDraftContent,
} from '@nri/contracts/character-persistence';
import { dndLevelOneVersion, resolveDndLevelOne } from '@nri/contracts/dnd-level-one';
import { officialVersions } from '../rulesets/packages.js';
import { fail, insertTemplate, mutate, personalScope, readTemplate, type Context } from './persistence.js';
import { normalizeProfile, writeProfile } from './profile.js';
import { actor, command, param, parse } from './request.js';

const path = '/api/character-creation-drafts';
const bodyLimit = 225_000;
const draftLimit = 50;
type DraftRow = Record<string, unknown> & { id: string; revision: number; updated_at: Date; content: unknown };
const storedDraftSchema = characterDraftContentSchema.extend({ abilityRoll: characterAbilityRollSchema.optional() });

async function findDraft(ctx: Context, id: string, lock = false) {
  const { rows } = await ctx.tx.execute<DraftRow>(sql`select id, revision, updated_at, content from character_builder_drafts
    where id=${id} and owner_user_id=${ctx.userId} and finished_template_id is null ${lock ? sql`for update` : sql``}`);
  const row = rows[0];
  if (!row) fail(404, 'NOT_FOUND');
  const { abilityRoll, ...content } = storedDraftSchema.parse(row.content);
  return characterDraftResponses.draft.parse({ id, revision: row.revision, updatedAt: new Date(row.updated_at).toISOString(),
    name: content.name, edition: content.edition, content, ...(abilityRoll && { abilityRoll }) });
}

export function registerCharacterCreation(app: FastifyInstance) {
  app.get(path, request => personalScope(actor(request), async ctx => {
    const result = await ctx.tx.execute(sql`select id, revision, updated_at, content->>'name' as name, content->>'edition' as edition
      from character_builder_drafts where owner_user_id=${ctx.userId} and finished_template_id is null
      order by updated_at desc, id limit ${draftLimit}`);
    return characterDraftResponses.list.parse({ items: result.rows.map(row => ({ id: row.id, revision: row.revision,
      updatedAt: new Date(row.updated_at as Date).toISOString(), name: row.name, edition: row.edition })) });
  }));
  app.get(path + '/:id', request => personalScope(actor(request), ctx => findDraft(ctx, param(request, 'id'))));
  app.post(path, { bodyLimit }, async (request, reply) => {
    const input = parse(characterDraftContentSchema, request.body);
    const result = await personalScope(actor(request), ctx => mutate(ctx, command(request), 'character.draft.create', input, 201, async () => {
      // Serialize the per-owner quota without locking unrelated character collections.
      await ctx.tx.execute(sql`select id from users where id=${ctx.userId} for no key update`);
      const count = await ctx.tx.execute(sql`select count(*)::int as count from character_builder_drafts
        where owner_user_id=${ctx.userId} and finished_template_id is null`);
      if (Number(count.rows[0]?.count) >= draftLimit) fail(409, 'RESOURCE_LIMIT');
      const profile = await normalizeProfile(input.profile);
      const created = await ctx.tx.execute<{ id: string }>(sql`insert into character_builder_drafts(owner_user_id, content)
        values(${ctx.userId}, ${JSON.stringify({ ...input, profile })}::jsonb) returning id`);
      const id = created.rows[0]!.id;
      return { id, data: await findDraft(ctx, id) };
    }, id => findDraft(ctx, id)));
    return reply.code(result.status).send(result.data);
  });
  app.patch(path + '/:id', { bodyLimit }, async (request, reply) => {
    const id = param(request, 'id');
    const { content, expectedRevision } = parse(updateCharacterDraftSchema, request.body);
    const result = await personalScope(actor(request), ctx => mutate(ctx, command(request), 'character.draft.update',
      { id, content, expectedRevision }, 200, async () => {
        const draft = await findDraft(ctx, id, true);
        if (draft.revision !== expectedRevision || draft.revision === 2147483647) fail(409, 'REVISION_CONFLICT');
        if (content.packageVersion !== draft.content.packageVersion) fail(409, 'INVALID_TRANSITION');
        const profile = await normalizeProfile(content.profile, draft.content.profile);
        await updateDraft(ctx, id, expectedRevision, { ...content, profile }, draft.abilityRoll);
        return { id, data: await findDraft(ctx, id) };
      }, resultId => findDraft(ctx, resultId)));
    return reply.code(result.status).send(result.data);
  });
  app.post(path + '/:id/ability-roll', { bodyLimit: 1024 }, async (request, reply) => {
    const id = param(request, 'id');
    const { expectedRevision } = parse(finishCharacterDraftSchema, request.body);
    const result = await personalScope(actor(request), ctx => mutate(ctx, command(request), 'character.draft.ability-roll',
      { id, expectedRevision }, 200, async () => {
        const draft = await findDraft(ctx, id, true);
        if (draft.abilityRoll) return { id, data: draft };
        if (draft.revision !== expectedRevision || draft.revision === 2147483647) fail(409, 'REVISION_CONFLICT');
        if (!draft.edition) fail(409, 'INVALID_TRANSITION');
        const packet = Array.from({ length: 6 }, () => Array.from({ length: 4 }, () => randomInt(1, 7)));
        await updateDraft(ctx, id, expectedRevision, draft.content, packet);
        return { id, data: await findDraft(ctx, id) };
      }, resultId => findDraft(ctx, resultId)));
    return reply.code(result.status).send(result.data);
  });
  app.post(path + '/:id/finish', { bodyLimit: 1024 }, async (request, reply) => {
    const id = param(request, 'id');
    const { expectedRevision } = parse(finishCharacterDraftSchema, request.body);
    const result = await personalScope(actor(request), ctx => mutate(ctx, command(request), 'character.draft.finish',
      { id, expectedRevision }, 201, async () => {
        const draft = await findDraft(ctx, id, true);
        if (draft.revision !== expectedRevision) fail(409, 'REVISION_CONFLICT');
        const request = readDndDraftCreation(draft.content);
        if (!request.success) fail(422, 'INVALID_CHARACTER_STATE');
        if (request.data.abilityAllocation.method === 'rolled') {
          if (!draft.abilityRoll) fail(422, 'INVALID_CHARACTER_STATE');
          const totals = characterAbilityRollTotals(draft.abilityRoll).sort((a, b) => a - b);
          const scores = Object.values(request.data.abilityAllocation.scores).sort((a, b) => a - b);
          if (!totals.every((total, index) => total === scores[index])) fail(422, 'INVALID_CHARACTER_STATE');
        }
        let state;
        try { state = resolveDndLevelOne(request.data); }
        catch { fail(422, 'INVALID_CHARACTER_STATE'); }
        const pin = officialVersions.find(version => version.pin.packageId === 'everdoor.dnd-' + request.data.edition
          && version.pin.version === (request.data.packageVersion ?? dndLevelOneVersion))?.pin;
        if (!pin) fail(503, 'PINNED_PACKAGE_UNAVAILABLE');
        const input = parse(createCharacterTemplateSchema, { ...state, pin, name: draft.content.name });
        const template = await insertTemplate(ctx, input, true);
        await writeProfile(ctx, template.id, true, 1, draft.content.profile);
        const archivedContent = JSON.stringify(draft.abilityRoll ? { abilityRoll: draft.abilityRoll } : {});
        await ctx.tx.execute(sql`update character_builder_drafts set finished_template_id=${template.id}, content=${archivedContent}::jsonb
          where id=${id} and owner_user_id=${ctx.userId}`);
        return { id: template.id, data: await readTemplate(ctx, template.id) };
      }, resultId => readTemplate(ctx, resultId)));
    return reply.code(result.status).send(characterPersistenceResponses.template.parse(result.data));
  });
}

async function updateDraft(ctx: Context, id: string, revision: number, content: CharacterDraftContent, abilityRoll?: CharacterAbilityRoll) {
  const stored = JSON.stringify({ ...content, ...(abilityRoll && { abilityRoll }) });
  await ctx.tx.execute(sql`update character_builder_drafts set content=${stored}::jsonb,
    revision=${revision + 1}, updated_at=now() where id=${id} and owner_user_id=${ctx.userId}`);
}
