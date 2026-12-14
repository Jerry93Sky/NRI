import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Server } from 'socket.io';
import {
  adjustLinkedCharacterResourceSchema, bindTokenCharacterSchema, characterPageQuerySchema,
  characterPersistenceResponses as responses,
  characterTemplateCollectionQuerySchema, copyTemplateSchema, setTemplateArchiveSchema,
  createCharacterAdmissionSchema, createCharacterTemplateSchema, createNpcSchema, decideCharacterAdmissionSchema,
  setCampaignRulesLockSchema, setCharacterArchiveSchema, setCharacterOwnerSchema, updateCharacterTemplateSchema,
  updateCharacterSheetSchema,
} from '@nri/contracts/character-persistence';
import { dndAdvancementCommandSchema, dndAdvancementDraftUpdateSchema, dndAdvancementDraftViewSchema, dndAdvancementViewSchema } from '@nri/contracts/dnd-progression';
import { applyRulesMigrationSchema, rulesMigrationQuerySchema, rulesMigrationReceiptSchema } from '@nri/contracts/rules-migration';
import { applyRulesMigration, previewRulesMigration } from '../rulesets/campaignMigration.js';
import { actor, command, param, parse } from './request.js';
import { changeAdvancement, readAdvancement, readAdvancementDraft, saveAdvancementDraft } from './progression.js';
import { registerSheetProfile } from './profile.js';
import { registerHeroFigures, placeApprovedHero } from './heroFigures.js';
import { registerCharacterCreation } from './creation.js';
import { registerRulesRoutes } from '../rulesets/routes.js';
import { RulesFault } from '../rulesets/packages.js';
import { publishTokenState } from '../../realtime/tokenEvents.js';
import { publishCharacterChanged, publishPlacementChanged } from '../../realtime/characterEvents.js';
import {
  adjustPlacementResource, bindCharacterPlacement, campaignScope, CharacterRequestError, copyTemplate, createAdmission, createNpc, createTemplate, decideAdmission,
  listAdmissions, listCharacters, listCharacterStarters, listTemplates, personalScope, readAdmission, readCharacter, readRules,
  readCharacterPlacement, readCharacterSheet, readTemplate, setRules, setTemplateArchive, updateCharacter, updateCharacterSheet, updateTemplate,
} from './persistence.js';

const bodyLimit = 32 * 1024;
const path = '/api/campaigns/:campaignId';
const personal = '/api/character-templates';
const placement = path + '/tokens/:tokenId/character';

export async function registerCharacterRoutes(app: FastifyInstance, io: Server) {
  app.addHook('onRequest', async (_request, reply) => { reply.header('Cache-Control', 'no-store'); });
  function invalidateSheet(request: FastifyRequest, campaignId: string, characterId: string, previousOwnerId?: string | null) {
    void publishCharacterChanged(io, campaignId, characterId, previousOwnerId)
      .catch(() => request.log.error('Committed character change could not be published'));
  }
  app.setErrorHandler((error, _request, reply) => {
    if(error instanceof RulesFault) return reply.code(error.status).send({error:error.code,...(error.diagnostics!==undefined ? {diagnostics:error.diagnostics} : {})});
    if (error instanceof CharacterRequestError) return reply.code(error.status).send(error.response);
    const status = (error as { statusCode?: number }).statusCode;
    if (status === 413) return reply.code(413).send({ error: 'PAYLOAD_TOO_LARGE' });
    if (status === 400) return reply.code(400).send({ error: 'INVALID_REQUEST' });
    throw error;
  });

  registerHeroFigures(app,io);
  const advancement = path + '/characters/:id/advancement';
  app.get(advancement + '/draft', async request => dndAdvancementDraftViewSchema.parse(
    await campaignScope(actor(request), param(request, 'campaignId'), false,
      ctx => readAdvancementDraft(ctx, param(request, 'id'))),
  ));
  app.put(advancement + '/draft', { bodyLimit }, async (request, reply) => {
    const input = parse(dndAdvancementDraftUpdateSchema, request.body);
    const result = await campaignScope(actor(request), param(request, 'campaignId'), true,
      ctx => saveAdvancementDraft(ctx, command(request), param(request, 'id'), input));
    return reply.code(result.status).send(dndAdvancementDraftViewSchema.parse(result.data));
  });
  app.get(advancement, async request => dndAdvancementViewSchema.parse(
    await campaignScope(actor(request), param(request, 'campaignId'), false,
      ctx => readAdvancement(ctx, param(request, 'id'))),
  ));
  app.post(advancement, { bodyLimit }, async (request, reply) => {
    const campaignId = param(request, 'campaignId');
    const characterId = param(request, 'id');
    const input = parse(dndAdvancementCommandSchema, request.body);
    const result = await campaignScope(actor(request), campaignId, true,
      ctx => changeAdvancement(ctx, command(request), characterId, input));
    if (result.id) invalidateSheet(request, campaignId, characterId);
    return reply.code(result.status).send(dndAdvancementViewSchema.parse(result.data));
  });

  registerSheetProfile(app);
  registerCharacterCreation(app);
  registerRulesRoutes(app,io);
  app.get(personal, async (request) => responses.templates.parse(await personalScope(actor(request),
    (ctx) => listTemplates(ctx, parse(characterTemplateCollectionQuerySchema, request.query)))));
  app.get('/api/character-packages', async (request) =>
    responses.starters.parse(await personalScope(actor(request), listCharacterStarters)));
  app.get(personal + '/:id', async (request) => responses.template.parse(await personalScope(actor(request),
    (ctx) => readTemplate(ctx, param(request, 'id')))));
  app.post(personal, { bodyLimit }, async (request, reply) => {
    const result = await personalScope(actor(request),
      (ctx) => createTemplate(ctx, command(request), parse(createCharacterTemplateSchema, request.body)));
    if (result.id) request.log.info({ action: 'character.template.create', actorId: result.actorId, templateId: result.id }, 'Character template changed');
    return reply.code(result.status).send(responses.template.parse(result.data));
  });
  app.patch(personal + '/:id', { bodyLimit }, async (request, reply) => {
    const result = await personalScope(actor(request), (ctx) =>
      updateTemplate(ctx, command(request), param(request, 'id'), parse(updateCharacterTemplateSchema, request.body)));
    if (result.id) request.log.info({ action: 'character.template.update', actorId: result.actorId, templateId: result.id }, 'Character template changed');
    return reply.code(result.status).send(responses.template.parse(result.data));
  });
  app.patch(personal + '/:id/archive', { bodyLimit }, async (request, reply) => {
    const result = await personalScope(actor(request), ctx => setTemplateArchive(ctx, command(request),
      param(request, 'id'), parse(setTemplateArchiveSchema, request.body)));
    return reply.code(result.status).send(responses.template.parse(result.data));
  });
  app.post(personal + '/:id/copy', { bodyLimit }, async (request, reply) => {
    const { expectedRevision } = parse(copyTemplateSchema, request.body);
    const result = await personalScope(actor(request), ctx => copyTemplate(ctx, command(request), param(request, 'id'), expectedRevision));
    return reply.code(result.status).send(responses.template.parse(result.data));
  });

  app.get(path + '/rules-migration', async (request) =>
    campaignScope(actor(request), param(request, 'campaignId'), false,
      ctx => previewRulesMigration(ctx, parse(rulesMigrationQuerySchema, request.query).targetVersion)));
  app.post(path + '/rules-migration', { bodyLimit }, async (request, reply) => {
    const campaignId = param(request, 'campaignId');
    const result = await campaignScope(actor(request), campaignId, true,
      ctx => applyRulesMigration(ctx, command(request), parse(applyRulesMigrationSchema, request.body)));
    const data = rulesMigrationReceiptSchema.parse(result.data);
    if (result.id) for (const sheet of data.plan.characters) invalidateSheet(request, campaignId, sheet.id);
    return reply.code(result.status).send(data);
  });

  app.get(path + '/rules-lock', async (request) => responses.rulesLock.parse(
    await campaignScope(actor(request), param(request, 'campaignId'), false, readRules)));
  app.put(path + '/rules-lock', { bodyLimit }, async (request, reply) => {
    const result = await campaignScope(actor(request), param(request, 'campaignId'), true,
      (ctx) => setRules(ctx, command(request), parse(setCampaignRulesLockSchema, request.body)));
    return reply.code(result.status).send(responses.rulesLock.parse(result.data));
  });

  app.get(path + '/character-admissions', async (request) => responses.admissions.parse(
    await campaignScope(actor(request), param(request, 'campaignId'), false,
      (ctx) => listAdmissions(ctx, parse(characterPageQuerySchema, request.query)))));
  app.get(path + '/character-admissions/:id', async (request) => responses.admission.parse(
    await campaignScope(actor(request), param(request, 'campaignId'), false, (ctx) => readAdmission(ctx, param(request, 'id')))));
  app.post(path + '/character-admissions', { bodyLimit }, async (request, reply) => {
    const result = await campaignScope(actor(request), param(request, 'campaignId'), true,
      (ctx) => createAdmission(ctx, command(request), parse(createCharacterAdmissionSchema, request.body)));
    return reply.code(result.status).send(responses.admission.parse(result.data));
  });
  app.post(path + '/character-admissions/:id/decision', { bodyLimit }, async (request, reply) => {
    const id = param(request, 'id');
    const campaignId = param(request, 'campaignId');
    const input = parse(decideCharacterAdmissionSchema, request.body);
    const {result,figure} = await campaignScope(actor(request), campaignId, true, async ctx=>{
      const result=await decideAdmission(ctx,command(request),id,input);
      const figure=result.id && result.data.admission.characterId && input.decision==='APPROVE'
        ? await placeApprovedHero(ctx,result.data.admission.characterId) : null;
      return { result,figure };
    }, { admissionId: id });
    if(figure) void publishTokenState(io,campaignId,figure.sceneId,[{...figure,publication:'create'}])
      .catch(()=>request.log.warn('Approved figure refresh failed'));
    if (result.id && result.data.admission.characterId) invalidateSheet(request, campaignId, result.data.admission.characterId);
    return reply.code(result.status).send(responses.admission.parse(result.data));
  });

  app.get(path + '/characters', async (request) => responses.characters.parse(
    await campaignScope(actor(request), param(request, 'campaignId'), false,
      (ctx) => listCharacters(ctx, parse(characterPageQuerySchema, request.query)))));
  app.get(path + '/characters/:id', async (request) => responses.character.parse(
    await campaignScope(actor(request), param(request, 'campaignId'), false, (ctx) => readCharacter(ctx, param(request, 'id')))));
  app.get(path + '/characters/:id/sheet', async (request) =>
    responses.sheet.parse(await campaignScope(actor(request), param(request, 'campaignId'), false,
      (ctx) => readCharacterSheet(ctx, param(request, 'id')))));
  app.patch(path + '/characters/:id', { bodyLimit }, async (request, reply) => {
    const campaignId = param(request, 'campaignId');
    const result = await campaignScope(actor(request), campaignId, true,
      (ctx) => updateCharacterSheet(ctx, command(request), param(request, 'id'), parse(updateCharacterSheetSchema, request.body)));
    if (result.id) invalidateSheet(request, campaignId, result.id);
    return reply.code(result.status).send(responses.character.parse(result.data));
  });
  app.post(path + '/characters', { bodyLimit }, async (request, reply) => {
    const campaignId = param(request, 'campaignId');
    const result = await campaignScope(actor(request), campaignId, true,
      (ctx) => createNpc(ctx, command(request), parse(createNpcSchema, request.body)));
    if (result.id) invalidateSheet(request, campaignId, result.id);
    return reply.code(result.status).send(responses.character.parse(result.data));
  });
  app.patch(path + '/characters/:id/owner', { bodyLimit }, async (request, reply) => {
    const input = parse(setCharacterOwnerSchema, request.body);
    const campaignId = param(request, 'campaignId');
    const result = await campaignScope(actor(request), campaignId, true,
      (ctx) => updateCharacter(ctx, command(request), param(request, 'id'), input), { ownerId: input.ownerUserId });
    if (result.id) invalidateSheet(request, campaignId, result.id, result.previousOwnerId);
    return reply.code(result.status).send(responses.character.parse(result.data));
  });
  app.patch(path + '/characters/:id/archive', { bodyLimit }, async (request, reply) => {
    const campaignId = param(request, 'campaignId');
    const result = await campaignScope(actor(request), campaignId, true,
      (ctx) => updateCharacter(ctx, command(request), param(request, 'id'), parse(setCharacterArchiveSchema, request.body)));
    if (result.id) invalidateSheet(request, campaignId, result.id, result.previousOwnerId);
    return reply.code(result.status).send(responses.character.parse(result.data));
  });

  app.get(placement, async (request) => responses.tokenCharacter.parse(
    await campaignScope(actor(request), param(request, 'campaignId'), false,
      (ctx) => readCharacterPlacement(ctx, param(request, 'tokenId')))));
  app.patch(placement, { bodyLimit }, async (request, reply) => {
    const campaignId = param(request, 'campaignId');
    const tokenId = param(request, 'tokenId');
    const result = await campaignScope(actor(request), campaignId, true,
      (ctx) => bindCharacterPlacement(ctx, command(request), tokenId, parse(bindTokenCharacterSchema, request.body)));
    if (result.id) void Promise.all([
      publishTokenState(io, campaignId, result.sceneId, [{ id: tokenId, version: result.data.tokenVersion, publication: 'update' }]),
      publishPlacementChanged(io, campaignId, result.sceneId, tokenId, result.previousCharacterId),
    ])
      .catch(() => request.log.error('Committed character placement could not be published'));
    return reply.code(result.status).send(responses.tokenCharacter.parse(result.data));
  });
  app.post(placement + '/resources/adjust', { bodyLimit }, async (request, reply) => {
    const campaignId = param(request, 'campaignId');
    const result = await campaignScope(actor(request), campaignId, true,
      (ctx) => adjustPlacementResource(ctx, command(request), param(request, 'tokenId'), parse(adjustLinkedCharacterResourceSchema, request.body)));
    if (result.id) invalidateSheet(request, campaignId, result.id);
    return reply.code(result.status).send(responses.tokenCharacter.parse(result.data));
  });
}
