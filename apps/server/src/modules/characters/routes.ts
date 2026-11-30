import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import {
  characterIdSchema, characterPageQuerySchema, characterPersistenceResponses as responses,
  createCharacterAdmissionSchema, createCharacterTemplateSchema, createNpcSchema, decideCharacterAdmissionSchema,
  setCampaignRulesLockSchema, setCharacterArchiveSchema, setCharacterOwnerSchema, updateCharacterTemplateSchema,
} from '@nri/contracts/character-persistence';
import { cookieName } from '../../config/runtime.js';
import { digest } from '../../security/access.js';
import { operationRequestId } from '../../security/operationReceipts.js';
import {
  campaignScope, CharacterRequestError, createAdmission, createNpc, createTemplate, decideAdmission, fail,
  listAdmissions, listCharacters, listTemplates, personalScope, readAdmission, readCharacter, readRules,
  readTemplate, setRules, updateCharacter, updateTemplate,
} from './persistence.js';

const bodyLimit = 32 * 1024;
const path = '/api/campaigns/:campaignId';
const personal = '/api/character-templates';

function parse<T>(schema: z.ZodType<T>, value: unknown) {
  const parsed = schema.safeParse(value);
  if (!parsed.success) fail(400, 'INVALID_REQUEST');
  return parsed.data;
}

function actor(request: FastifyRequest) {
  const cookie = request.cookies[cookieName];
  if (!cookie) fail(401, 'UNAUTHENTICATED');
  return digest(cookie);
}

function param(request: FastifyRequest, name: string) {
  return parse(characterIdSchema, (request.params as Record<string, unknown>)[name]);
}

function command(request: FastifyRequest) {
  const key = operationRequestId(request.headers['idempotency-key']);
  if (!key || key === 'invalid') fail(400, 'INVALID_REQUEST');
  return key;
}

export async function registerCharacterRoutes(app: FastifyInstance) {
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof CharacterRequestError) return reply.code(error.status).send(error.response);
    const status = (error as { statusCode?: number }).statusCode;
    if (status === 413) return reply.code(413).send({ error: 'PAYLOAD_TOO_LARGE' });
    if (status === 400) return reply.code(400).send({ error: 'INVALID_REQUEST' });
    throw error;
  });

  app.get(personal, async (request) => responses.templates.parse(await personalScope(actor(request),
    (ctx) => listTemplates(ctx, parse(characterPageQuerySchema, request.query)))));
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
    const input = parse(decideCharacterAdmissionSchema, request.body);
    const result = await campaignScope(actor(request), param(request, 'campaignId'), true,
      (ctx) => decideAdmission(ctx, command(request), id, input), { admissionId: id });
    return reply.code(result.status).send(responses.admission.parse(result.data));
  });

  app.get(path + '/characters', async (request) => responses.characters.parse(
    await campaignScope(actor(request), param(request, 'campaignId'), false,
      (ctx) => listCharacters(ctx, parse(characterPageQuerySchema, request.query)))));
  app.get(path + '/characters/:id', async (request) => responses.character.parse(
    await campaignScope(actor(request), param(request, 'campaignId'), false, (ctx) => readCharacter(ctx, param(request, 'id')))));
  app.post(path + '/characters', { bodyLimit }, async (request, reply) => {
    const result = await campaignScope(actor(request), param(request, 'campaignId'), true,
      (ctx) => createNpc(ctx, command(request), parse(createNpcSchema, request.body)));
    return reply.code(result.status).send(responses.character.parse(result.data));
  });
  app.patch(path + '/characters/:id/owner', { bodyLimit }, async (request, reply) => {
    const input = parse(setCharacterOwnerSchema, request.body);
    const result = await campaignScope(actor(request), param(request, 'campaignId'), true,
      (ctx) => updateCharacter(ctx, command(request), param(request, 'id'), input), { ownerId: input.ownerUserId });
    return reply.code(result.status).send(responses.character.parse(result.data));
  });
  app.patch(path + '/characters/:id/archive', { bodyLimit }, async (request, reply) => {
    const result = await campaignScope(actor(request), param(request, 'campaignId'), true,
      (ctx) => updateCharacter(ctx, command(request), param(request, 'id'), parse(setCharacterArchiveSchema, request.body)));
    return reply.code(result.status).send(responses.character.parse(result.data));
  });
}
