import {publishCombat} from '../geometry/combat.js';
import type { FastifyInstance } from 'fastify';
import type { Server } from 'socket.io';
import { randomInt } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  characterPackageIdentitySchema,
  characterPackagePinSchema,
  characterStateSchema,
} from '@nri/contracts/characters';
import {
  characterIdSchema,
  characterPageQuerySchema,
  characterPersistenceResponses,
} from '@nri/contracts/character-persistence';
import {
  confirmRuleSchema,
  decideHitDamageSchema,
  dndConcentrationCommandSchema,
  dndConcentrationResponseSchema,
  dndInspirationGrantResponseSchema,
  heroicRerollSchema,
  pendingHitDamageSchema,
  ruleActionsQuerySchema,
  ruleActionsResponseSchema,
  ruleCommandSchema,
  rulePolicyCommandSchema,
  rulePolicyResponseSchema,
  ruleRunResponseSchema,
  ruleReplayResponseSchema,
  rulesetListSchema,
  rulesetDetailSchema,
  rulesetPublishedSchema,
  rulesetExportSchema,
  rulesetBuiltinsSchema,
  rulesetSandboxResponseSchema,
} from '@nri/contracts/rule-http';
import {
  compileRuleset,
  executeRuleAction,
  ruleId,
  ruleLimits,
  seededRuleRoll,
  simulateRuleAction,
} from '@nri/contracts/rules';
import { db } from '../../db/index.js';
import { messages, users } from '../../db/schema.js';
import { publishChat } from '../../realtime/chatDiceEvents.js';
import { publishCharacterChanged } from '../../realtime/characterEvents.js';
import { actor, command, param, parse } from '../characters/request.js';
import {
  campaignScope,
  campaignStarters,
  listCharacters,
  personalScope,
  personalStarters,
} from '../characters/persistence.js';
import {
  createProject,
  checked,
  detail,
  exportVersion,
  listRulesets,
  publishProject,
  updateProject,
} from './library.js';
import { availableActions, confirm, decideHitDamage, execute, pendingHitDamage, proposeHitDamage, readPolicy, rerollWithHeroicInspiration,
  updatePolicy, replay } from './actions.js';
import { officialVersions } from './packages.js';
import { changeConcentration, readConcentration } from './dndConcentration.js';
import { grantInspiration } from './dndInspiration.js';

const library = '/api/rulesets';
const campaign = '/api/campaigns/:campaignId';
const actions = campaign + '/characters/:id/rule-actions';
const concentration = campaign + '/characters/:id/concentration';
const body = { bodyLimit: ruleLimits.bytes + 4096 };
const revision = z.number().int().min(1).max(2147483647);
const packageBody = z.strictObject({ definition: z.unknown() });
const edit = z.union([
  z.strictObject({ expectedRevision: revision, definition: z.unknown() }),
  z.strictObject({ expectedRevision: revision, archived: z.boolean() }),
]);
const sandbox = z.strictObject({
  definition: z.unknown(),
  formId: ruleId,
  actionId: ruleId,
  values: characterStateSchema.shape.values,
  states: z.array(ruleId).max(ruleLimits.states).default([]),
  difficulty: z.number().int().min(-ruleLimits.numeric).max(ruleLimits.numeric).optional(),
  target: z.number().min(-ruleLimits.numeric).max(ruleLimits.numeric).optional(),
  seed: z.number().int().min(0).max(0xffffffff).optional(),
  iterations: z.number().int().min(1).max(ruleLimits.trials).optional(),
});

export function registerRulesRoutes(app: FastifyInstance, io: Server) {
  app.get(library, async (r) => {
    const { cursor } = parse(z.strictObject({ cursor: characterIdSchema.optional() }), r.query);
    return rulesetListSchema.parse(await personalScope(actor(r), (ctx) => listRulesets(ctx, cursor)));
  });
  app.get(library + '/builtins', async (r) =>
    personalScope(actor(r), async () => rulesetBuiltinsSchema.parse({ items: officialVersions })),
  );
  app.get(library + '/starters', async (r) =>
    characterPersistenceResponses.starters.parse(await personalScope(actor(r), personalStarters)),
  );
  app.get(library + '/:id', async (r) =>
    rulesetDetailSchema.parse(await personalScope(actor(r), (ctx) => detail(ctx, param(r, 'id')))),
  );
  app.post(library, body, async (r, reply) => {
    const input = parse(packageBody, r.body);
    const result = await personalScope(actor(r), (ctx) => createProject(ctx, command(r), input.definition));
    return reply.code(result.status).send(rulesetDetailSchema.parse(result.data));
  });
  app.patch(library + '/:id', body, async (r, reply) => {
    const input = parse(edit, r.body);
    const result = await personalScope(actor(r), (ctx) => updateProject(ctx, command(r), param(r, 'id'), input));
    return reply.code(result.status).send(rulesetDetailSchema.parse(result.data));
  });
  app.post(library + '/:id/publish', body, async (r, reply) => {
    const input = parse(z.strictObject({ expectedRevision: revision }), r.body);
    const result = await personalScope(actor(r), (ctx) =>
      publishProject(ctx, command(r), param(r, 'id'), input.expectedRevision),
    );
    return reply.code(result.status).send(rulesetPublishedSchema.parse(result.data));
  });
  app.get(library + '/:id/versions/:version/export', async (r) => {
    const version = parse(characterPackageIdentitySchema.shape.version, (r.params as { version: string }).version);
    return rulesetExportSchema.parse(
      await personalScope(actor(r), (ctx) => exportVersion(ctx, param(r, 'id'), version)),
    );
  });
  app.post(library + '/import', body, async (r, reply) => {
    const input = parse(packageBody.extend({ pin: characterPackagePinSchema }), r.body);
    const result = await personalScope(actor(r), (ctx) => createProject(ctx, command(r), input.definition, input.pin));
    return reply.code(result.status).send(rulesetDetailSchema.parse(result.data));
  });
  app.post(library + '/sandbox', { ...body, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (r) => {
    await personalScope(actor(r), async () => true);
    const input = parse(sandbox, r.body);
    const def = checked(compileRuleset(input.definition));
    const seed = input.seed ?? randomInt(0, 0x100000000);
    const result = checked(executeRuleAction(def, input, seededRuleRoll(seed)), 'RULE_ACTION_FAILED');
    const sim = input.iterations
      ? checked(simulateRuleAction(def, input, input.iterations, seed), 'RULE_ACTION_FAILED')
      : undefined;
    return rulesetSandboxResponseSchema.parse({
      seed,
      result,
      ...(sim && {
        simulation: {
          iterations: sim.trials,
          min: sim.min,
          max: sim.max,
          mean: sim.mean,
          outcomes: sim.outcomes,
          scores: sim.scores,
        },
      }),
    });
  });
  app.get(campaign + '/characters/:id/rule-targets', async (r) =>
    characterPersistenceResponses.characters.parse(
      await campaignScope(actor(r), param(r, 'campaignId'), false, (ctx) =>
        listCharacters(ctx, parse(characterPageQuerySchema, r.query), param(r, 'id')),
      ),
    ),
  );
  app.get(campaign + '/character-starters', async (r) =>
    characterPersistenceResponses.starters.parse(
      await campaignScope(actor(r), param(r, 'campaignId'), false, campaignStarters),
    ),
  );
  app.get(campaign + '/rule-policy', async (r) =>
    rulePolicyResponseSchema.parse(await campaignScope(actor(r), param(r, 'campaignId'), false, readPolicy)),
  );
  app.put(campaign + '/rule-policy', async (r, reply) => {
    const result = await campaignScope(actor(r), param(r, 'campaignId'), true, (ctx) =>
      updatePolicy(ctx, command(r), parse(rulePolicyCommandSchema, r.body)),
    );
    return reply.code(result.status).send(rulePolicyResponseSchema.parse(result.data));
  });
  app.get(actions, async (r) => {
    const { sceneId } = parse(ruleActionsQuerySchema, r.query);
    return ruleActionsResponseSchema.parse(
      await campaignScope(actor(r), param(r, 'campaignId'), false, (ctx) => availableActions(ctx, param(r, 'id'), sceneId)),
    );
  });
  app.get(actions + '/:runId/replay', async (r) =>
    ruleReplayResponseSchema.parse(
      await campaignScope(actor(r), param(r, 'campaignId'), false, (ctx) =>
        replay(ctx, param(r, 'id'), param(r, 'runId')),
      ),
    ),
  );
  async function notify(campaignId: string, characterId: string, runId: string, applied: boolean) {
    await Promise.all([publishCombat(io,campaignId,runId),publishCharacterChanged(io, campaignId, characterId, undefined, applied ? undefined : runId)]);
    const [row] = await db
      .select({ msg: messages, name: users.displayName })
      .from(messages)
      .innerJoin(users, eq(users.id, messages.senderId))
      .where(and(eq(messages.id, runId), eq(messages.campaignId, campaignId)));
    if (row) {
      const { requestDigest: _digest, ...message } = row.msg;
      await publishChat(io, message, row.name, undefined, undefined);
    }
  }
  app.post(actions, async (r, reply) => {
    const campaignId = param(r, 'campaignId'),
      id = param(r, 'id');
    const result = await campaignScope(actor(r), campaignId, true, (ctx) =>
      execute(ctx, command(r), id, parse(ruleCommandSchema, r.body)),
    );
    if (result.id)
      void notify(campaignId, id, result.id, result.data.run.status === 'applied').catch(() =>
        r.log.error('Committed rule action could not be published'),
      );
    return reply.code(result.status).send(ruleRunResponseSchema.parse(result.data));
  });
  app.post(actions + '/:runId/confirm', async (r, reply) => {
    const campaignId = param(r, 'campaignId'),
      id = param(r, 'id');
    const result = await campaignScope(actor(r), campaignId, true, (ctx) =>
      confirm(ctx, command(r), id, param(r, 'runId'), parse(confirmRuleSchema, r.body).expectedRevision),
    );
    if (result.id)
      void notify(campaignId, id, result.id, result.data.run.status === 'applied').catch(() =>
        r.log.error('Committed rule action could not be published'),
      );
    return reply.code(result.status).send(ruleRunResponseSchema.parse(result.data));
  });
  app.get(campaign + '/hit-damage', async r => pendingHitDamageSchema.parse(
    await campaignScope(actor(r), param(r, 'campaignId'), false, pendingHitDamage),
  ));
  app.get(concentration, async r => dndConcentrationResponseSchema.parse(await campaignScope(actor(r), param(r, 'campaignId'), false,
    ctx => readConcentration(ctx, param(r, 'id')))));
  app.post(concentration, async (r, reply) => {
    const campaignId = param(r, 'campaignId');
    const id = param(r, 'id');
    const input = parse(dndConcentrationCommandSchema, r.body);
    const result = await campaignScope(actor(r), campaignId, true, ctx => changeConcentration(ctx, command(r), id, input));
    if (result.id) void publishCharacterChanged(io, campaignId, id).catch(() => r.log.error('Committed concentration decision could not be published'));
    return reply.code(result.status).send(dndConcentrationResponseSchema.parse(result.data));
  });
  app.post(campaign + '/characters/:id/inspiration', async (r, reply) => {
    parse(z.strictObject({}), r.body);
    const campaignId = param(r, 'campaignId');
    const id = param(r, 'id');
    const result = await campaignScope(actor(r), campaignId, true, ctx => grantInspiration(ctx, command(r), id));
    if (result.id) void publishCharacterChanged(io, campaignId, id).catch(() => r.log.error('Inspiration award could not be published'));
    return reply.code(result.status).send(dndInspirationGrantResponseSchema.parse(result.data));
  });
  app.post(actions + '/:runId/heroic-reroll', async (r, reply) => {
    const campaignId = param(r, 'campaignId');
    const id = param(r, 'id');
    const input = parse(heroicRerollSchema, r.body);
    const result = await campaignScope(actor(r), campaignId, true, ctx => rerollWithHeroicInspiration(ctx, command(r), id, param(r, 'runId'), input));
    if (result.id) void publishCharacterChanged(io, campaignId, id, undefined, result.id).catch(() => r.log.error('Heroic reroll could not be published'));
    return reply.code(result.status).send(ruleRunResponseSchema.parse(result.data));
  });
  app.post(actions + '/:runId/hit-damage', async (r, reply) => {
    parse(z.strictObject({}), r.body);
    const campaignId = param(r, 'campaignId');
    const id = param(r, 'id');
    const result = await campaignScope(actor(r), campaignId, true, ctx => proposeHitDamage(ctx, command(r), id, param(r, 'runId')));
    if (result.id) void publishCharacterChanged(io, campaignId, id, undefined, result.id).catch(() =>
      r.log.error('Committed damage proposal could not be published'));
    return reply.code(result.status).send(ruleRunResponseSchema.parse(result.data));
  });
  app.post(actions + '/:runId/hit-damage/decision', async (r, reply) => {
    const campaignId = param(r, 'campaignId');
    const id = param(r, 'id');
    const decision = parse(decideHitDamageSchema, r.body);
    const result = await campaignScope(actor(r), campaignId, true, ctx => decideHitDamage(ctx, command(r), id, param(r, 'runId'), decision));
    if (result.id) void Promise.all([
      publishCharacterChanged(io, campaignId, id, undefined, result.id),
      ...(result.data.targetForRefresh ? [publishCharacterChanged(io, campaignId, result.data.targetForRefresh)] : []),
    ]).catch(() => r.log.error('Committed damage decision could not be published'));
    return reply.code(result.status).send(ruleRunResponseSchema.parse({ run: result.data.run }));
  });
}
