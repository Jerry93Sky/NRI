import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { io } from 'socket.io-client';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createRulesetExample, defaultRuleValues } from '@nri/contracts/rules';

const url = new URL(process.env.DATABASE_URL);
assert.equal(process.env.NODE_ENV, 'test');
assert.equal(url.pathname, '/nri_ruleset_test');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
const uploads = await mkdtemp(join(tmpdir(), 'everdoor-rules-'));
process.env.UPLOAD_DIR = uploads;
const { db, pool } = await import('../dist/db/index.js');
await migrate(db, { migrationsFolder: './drizzle' });
const { createApp } = await import('../dist/app.js');
const app = await createApp();
const listenUrl = await app.listen({ host: '127.0.0.1', port: 0 });
const sockets = [];
async function observe(user, campaignId) {
  const socket = io(listenUrl, {
    transports: ['websocket'],
    extraHeaders: { cookie: user.cookie },
    autoConnect: false,
    reconnection: false,
  });
  sockets.push(socket);
  const connected = once(socket, 'connect', { signal: AbortSignal.timeout(5000) });
  socket.connect();
  await connected;
  assert.equal((await socket.timeout(5000).emitWithAck('campaign:join', campaignId)).ok, true);
  return socket;
}
const uid = randomUUID(),
  pass = () => console.log('PASS ' + step);
let step = 'setup';
async function req(user, path, method = 'GET', payload, key = randomUUID()) {
  const r = await app.inject({
    url: '/api' + path,
    method,
    headers: { ...(user && { cookie: user.cookie }), 'idempotency-key': key },
    ...(payload && { payload }),
  });
  return {
    status: r.statusCode,
    body: r.statusCode === 204 ? null : r.json(),
    cookie: r.cookies.find((c) => c.name === 'nri_session')?.value,
  };
}
async function status(expected, ...args) {
  const r = await req(...args);
  assert.equal(r.status, expected, step + ' ' + args[1] + ': ' + JSON.stringify(r.body));
  return r.body;
}
async function user(name) {
  const r = await req(null, '/auth/register', 'POST', {
    email: name + uid + '@example.invalid',
    password: randomUUID(),
    displayName: name,
  });
  assert.equal(r.status, 201);
  return { id: r.body.user.id, cookie: 'nri_session=' + r.cookie };
}
try {
  const gm = await user('artisan'),
    player = await user('scout'),
    stranger = await user('outsider');
  const definition = createRulesetExample('homebrew.p' + uid.replaceAll('-', ''), 'Lantern table', 'lantern');
  const form = definition.forms[0];
  const resource = form.fields.find((f) => f.kind === 'resource');
  const action = definition.actions.find((a) => a.costs.length > 0);
  action.automation = 'auto';
  action.outcomes = [{ id: 'steady', label: 'Steady', effects: [{ type: 'addState', stateId: 'focused' }] }];
  form.fields.push({
    id: 'secret',
    kind: 'attribute',
    label: 'Private GM field',
    min: 0,
    max: 10,
    default: 7,
    read: 'manager',
    edit: 'manager',
    useInFormula: true,
  });
  form.fields.push({
    ...form.fields.find((f) => f.kind === 'derived'),
    id: 'ratio',
    label: 'Ratio',
    min: 0,
    max: 2,
    formula: {
      op: 'div',
      args: [
        { op: 'literal', value: 5 },
        { op: 'literal', value: 4 },
      ],
    },
  });
  const publicField = form.fields.find((f) => f.kind === 'attribute');
  publicField.read = 'public';
  definition.actions.push({
    ...structuredClone(action),
    id: 'contest',
    targetFieldId: publicField.id,
    check: { op: 'target' },
  });
  definition.actions.push({
    id: 'announce',
    formId: form.id,
    audience: 'public',
    automation: 'calculate',
    difficulty: 0,
    label: 'Signal',
    description: 'Give a public signal',
    costs: [],
    check: { op: 'dice', count: 1, sides: 6 },
    outcomes: [{ id: 'heard', label: 'Signal heard', effects: [] }],
  });
  definition.actions.push({ ...structuredClone(definition.actions.at(-1)), id: 'gm-review', audience: 'manager' });
  definition.forms.push({ ...structuredClone(form), id: 'alternate', label: 'Alternate' });
  const first = (requested) =>
    Object.fromEntries(Object.entries(defaultRuleValues(form)).filter(([k]) => k !== 'secret' || requested));
  step = 'draft ownership, validation, publication and archival integrity';
  const createKey = randomUUID(),
    draft = (await status(201, gm, '/rulesets', 'POST', { definition }, createKey)).ruleset;
  assert.equal((await status(200, gm, '/rulesets', 'POST', { definition }, createKey)).ruleset.id, draft.id);
  const base = '/rulesets/' + draft.id;
  await status(404, stranger, base);
  const invalid = structuredClone(definition);
  invalid.actions[0].check = { op: 'field', fieldId: 'missing' };
  const updated = (await status(200, gm, base, 'PATCH', { expectedRevision: 1, definition: invalid })).ruleset;
  await status(409, gm, base, 'PATCH', { expectedRevision: 1, definition });
  await status(422, gm, base + '/publish', 'POST', { expectedRevision: updated.revision });
  const valid = (await status(200, gm, base, 'PATCH', { expectedRevision: updated.revision, definition })).ruleset;
  const publishKey = randomUUID(),
    pub = { expectedRevision: valid.revision };
  const { pin, ruleset: published } = await status(201, gm, base + '/publish', 'POST', pub, publishKey);
  const exported = await status(200, gm, base + '/versions/' + pin.version + '/export');
  await status(404, player, base + '/versions/' + pin.version + '/export');
  await status(422, player, '/rulesets/import', 'POST', { ...exported, pin: { ...pin, digest: '0'.repeat(64) } });
  const imported = await status(201, player, '/rulesets/import', 'POST', exported);
  assert.notEqual(imported.ruleset.packageId, pin.packageId);
  assert.deepEqual(imported.ruleset.importedFrom, pin);
  await assert.rejects(
    pool.query('UPDATE ruleset_versions SET definition=definition WHERE project_id=$1', [draft.id]),
    /immutable/,
  );
  pass();
  step = 'exact campaign pin, authorized player template, hidden values and admission';
  const foreign = await req(stranger, '/campaigns', 'POST', { title: 'Denied', rulesPin: pin });
  assert.ok(foreign.status >= 400);
  const { campaign } = await status(201, gm, '/campaigns', 'POST', { title: 'Rules trial', rulesPin: pin });
  const cp = '/campaigns/' + campaign.id;
  assert.deepEqual((await status(200, gm, cp + '/rules-lock')).rulesLock.pin, pin);
  const { invitation } = await status(201, gm, '/invitations', 'POST', { campaignId: campaign.id });
  await status(200, player, '/invitations/' + invitation + '/accept', 'POST');
  const starters = await status(200, player, cp + '/character-starters');
  const starter = starters.items.find((s) => s.pin.digest === pin.digest);
  assert.ok(starter);
  assert.equal(Object.hasOwn(starter.values, 'secret'), false);
  assert.ok(!starter.form.fields.some((f) => f.id === 'secret'));
  const tpl = { name: 'Nora', pin, formId: form.id, values: first(false) };
  await status(422, player, '/character-templates', 'POST', { ...tpl, values: first(true) });
  const { template } = await status(201, player, '/character-templates', 'POST', tpl);
  assert.ok(!Object.hasOwn(template.values, 'secret'));
  await status(403, player, '/character-templates/' + template.id, 'PATCH', {
    expectedRevision: 1,
    values: { secret: 3 },
  });
  const { admission } = await status(201, player, cp + '/character-admissions', 'POST', {
    templateId: template.id,
    expectedTemplateRevision: 1,
  });
  assert.ok(!Object.hasOwn(admission.values, 'secret'));
  const approved = (
    await status(200, gm, cp + '/character-admissions/' + admission.id + '/decision', 'POST', {
      expectedRevision: 1,
      decision: 'APPROVE',
    })
  ).admission;
  const sheetPath = cp + '/characters/' + approved.characterId,
    act = sheetPath + '/rule-actions';
  assert.equal((await status(200, gm, sheetPath)).character.values.secret, 7);
  assert.ok(!Object.hasOwn((await status(200, player, sheetPath)).character.values, 'secret'));
  await status(404, stranger, act);
  await status(422, player, sheetPath, 'PATCH', { expectedRevision: 1, values: { secret: 2 } });
  pass();
  step = 'sandbox reset and deterministic results, optimistic concurrency and transactional rollback';
  const sample = { definition, formId: form.id, values: first(true), actionId: action.id, seed: 42, iterations: 12 };
  const sim = await status(200, gm, '/rulesets/sandbox', 'POST', sample);
  assert.deepEqual(await status(200, gm, '/rulesets/sandbox', 'POST', sample), sim);
  assert.equal(
    Object.values(sim.simulation.scores).reduce((a, b) => a + b),
    12,
  );
  assert.equal(
    Object.values(sim.simulation.outcomes).reduce((a, b) => a + b),
    12,
  );
  const request = { actionId: action.id, expectedRevision: 1, mode: 'confirm' },
    k = randomUUID();
  await status(400, player, act, 'POST', { ...request, score: 999 });
  await status(403, player, act, 'POST', { ...request, difficulty: 999 });
  const proposed = (await status(201, player, act, 'POST', request, k)).run;
  assert.deepEqual((await status(200, player, act, 'POST', request, k)).run, proposed);
  await status(409, player, act, 'POST', { ...request, mode: 'calculate' }, k);
  assert.equal((await status(200, player, sheetPath)).character.revision, 1);
  const confirm = act + '/' + proposed.id + '/confirm',
    ck = randomUUID();
  await pool.query(
    "CREATE FUNCTION inject_rule_abort() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture rollback'; END $$",
  );
  try {
    await pool.query(
      'CREATE TRIGGER test_rollback BEFORE INSERT OR UPDATE ON rule_character_states FOR EACH ROW EXECUTE FUNCTION inject_rule_abort()',
    );
    await status(500, player, confirm, 'POST', { expectedRevision: 1 }, ck);
    assert.equal((await status(200, player, sheetPath)).character.revision, 1);
    assert.equal((await status(200, player, act)).history[0].status, 'pending');
  } finally {
    await pool.query('DROP FUNCTION inject_rule_abort() CASCADE');
  }
  const done = (await status(200, player, confirm, 'POST', { expectedRevision: 1 }, ck)).run;
  assert.equal(done.status, 'applied');
  assert.deepEqual(done.rolls, proposed.rolls);
  assert.deepEqual((await status(200, player, confirm, 'POST', { expectedRevision: 1 }, ck)).run, done);
  const journal = act + '/' + proposed.id + '/replay';
  await status(403, player, journal);
  const replay = await status(200, gm, journal);
  assert.equal(replay.verified, true);
  assert.deepEqual(replay.result.rolls, proposed.rolls);
  assert.equal(replay.input.values.secret, 7);
  const paid = (await status(200, player, sheetPath)).character;
  assert.equal(paid.values[resource.id], first(true)[resource.id] - action.costs[0].amount);
  const race = await Promise.all([
    req(player, act, 'POST', { ...request, mode: 'apply', expectedRevision: 2 }),
    req(player, act, 'POST', { ...request, mode: 'apply', expectedRevision: 2 }),
  ]);
  assert.deepEqual(race.map((r) => r.status).sort(), [201, 409]);
  assert.equal((await status(200, gm, act)).history.filter((r) => r.status === 'applied').length, 2);
  assert.ok((await status(200, player, act)).conditions.length);
  const npc = (
    await status(201, gm, cp + '/characters', 'POST', { name: 'Guide', formId: form.id, values: first(true) })
  ).character;
  const otherForm = (
    await status(201, gm, cp + '/characters', 'POST', { name: 'Alternate', formId: 'alternate', values: first(true) })
  ).character;
  const targetList = sheetPath + '/rule-targets';
  const playerTargets = await status(200, player, targetList);
  assert.deepEqual(
    playerTargets.items.map((t) => t.id),
    [approved.characterId],
  );
  const firstPage = await status(200, gm, targetList + '?limit=1');
  const secondPage = await status(200, gm, targetList + '?limit=1&cursor=' + firstPage.nextCursor);
  assert.deepEqual([firstPage.items[0].id, secondPage.items[0].id].sort(), [approved.characterId, npc.id].sort());
  assert.equal((await status(200, player, sheetPath)).character.derived.ratio, 1.25);
  assert.ok(!(await status(200, gm, targetList)).items.some((t) => t.id === otherForm.id));
  const targetCheck = {
    actionId: 'contest',
    expectedRevision: 3,
    mode: 'confirm',
    targetCharacterId: npc.id,
    expectedTargetRevision: 1,
  };
  await status(404, player, act, 'POST', targetCheck);
  const targetRun = (await status(201, gm, act, 'POST', targetCheck)).run;
  assert.equal(targetRun.score, npc.values[publicField.id]);
  await status(200, gm, cp + '/characters/' + npc.id, 'PATCH', { expectedRevision: 1, name: 'Veteran guide' });
  await status(409, gm, act + '/' + targetRun.id + '/confirm', 'POST', { expectedRevision: 3 });
  const announceKey = randomUUID(),
    announce = { actionId: 'announce', expectedRevision: 3, mode: 'calculate' };
  const announced = (await status(201, player, act, 'POST', announce, announceKey)).run;
  assert.deepEqual((await status(200, player, act, 'POST', announce, announceKey)).run, announced);
  assert.deepEqual((await pool.query('select body from chat_messages where campaign_id=$1', [campaign.id])).rows, [
    { body: announced.summary },
  ]);
  const policy = { expectedRevision: 0, automatic: false, difficulty: 993 };
  await status(403, player, cp + '/rule-policy', 'PUT', policy);
  await status(200, gm, cp + '/rule-policy', 'PUT', policy);
  assert.equal((await status(200, player, cp + '/rule-policy')).policy.difficulty, null);
  assert.equal((await status(200, player, act)).actions[0].difficulty, null);
  await status(409, player, act, 'POST', { ...request, mode: 'apply', expectedRevision: 3 });
  pass();
  step = 'historical version and collection lifecycle';
  const changed = structuredClone(definition);
  changed.version = '1.1.0';
  changed.name = 'Revised lanterns';
  const saved = (await status(200, gm, base, 'PATCH', { expectedRevision: published.revision, definition: changed }))
    .ruleset;
  const { pin: next, ruleset: last } = await status(201, gm, base + '/publish', 'POST', {
    expectedRevision: saved.revision,
  });
  assert.deepEqual((await status(200, gm, base + '/publish', 'POST', pub, publishKey)).pin, pin);
  assert.deepEqual(await status(200, gm, base + '/versions/' + pin.version + '/export'), exported);
  await status(409, gm, cp + '/rules-lock', 'PUT', { expectedRevision: 1, pin: next });
  const c2 = (await status(201, gm, '/campaigns', 'POST', { title: 'Revision two', rulesPin: next })).campaign;
  assert.deepEqual((await status(200, gm, '/campaigns/' + c2.id + '/rules-lock')).rulesLock.pin, next);
  await status(200, gm, base, 'PATCH', { expectedRevision: last.revision, archived: true });
  assert.equal((await status(200, player, sheetPath)).character.pin.version, '1.0.0');
  assert.equal(
    (await status(200, player, cp + '/character-starters')).items.some((s) => s.pin.digest === pin.digest),
    true,
  );
  assert.ok((await req(gm, '/campaigns', 'POST', { title: 'Archived package denied', rulesPin: pin })).status >= 400);
  assert.equal((await status(200, gm, '/character-packages')).items.length, 2);
  const current = (await status(200, gm, sheetPath)).character;
  const gmSocket = await observe(gm, campaign.id);
  const playerSocket = await observe(player, campaign.id);
  const playerChanges = [];
  playerSocket.on('character:changed', (message) => playerChanges.push(message));
  const privateObserved = once(gmSocket, 'character:changed', { signal: AbortSignal.timeout(5000) });
  await status(201, gm, act, 'POST', { actionId: 'gm-review', expectedRevision: current.revision, mode: 'calculate' });
  await privateObserved;
  const publicObserved = once(playerSocket, 'character:changed', { signal: AbortSignal.timeout(5000) });
  await status(201, gm, act, 'POST', { actionId: 'announce', expectedRevision: current.revision, mode: 'calculate' });
  await publicObserved;
  assert.deepEqual(playerChanges, [{ campaignId: campaign.id }]);
  for (const socket of sockets) socket.disconnect();
  const empty = (
    await status(200, gm, sheetPath, 'PATCH', { expectedRevision: current.revision, values: { [resource.id]: 0 } })
  ).character;
  const denied = await status(422, player, act, 'POST', {
    actionId: action.id,
    mode: 'calculate',
    expectedRevision: empty.revision,
  });
  assert.deepEqual(denied, { error: 'RULE_ACTION_FAILED' });
  const gmDenied = await status(422, gm, act, 'POST', {
    actionId: action.id,
    mode: 'calculate',
    expectedRevision: empty.revision,
  });
  assert.ok(gmDenied.diagnostics.some((d) => d.code === 'INSUFFICIENT_RESOURCE'));
  // An explicit physical removal cascades only campaign data, including runs and their target references.
  await pool.query('DELETE FROM campaigns WHERE id=$1', [campaign.id]);
  assert.equal((await pool.query('SELECT id FROM rule_runs WHERE campaign_id=$1', [campaign.id])).rowCount, 0);
  assert.deepEqual((await status(200, gm, base + '/versions/' + pin.version + '/export')).pin, pin);
  assert.equal((await status(200, gm, '/campaigns/' + c2.id + '/rules-lock')).rulesLock.pin.digest, next.digest);
  pass();

  step = 'D0 edition pins, admission isolation and persisted D20 replay';
  const builtins = (await status(200, gm, '/rulesets/builtins')).items;
  const dnd2014 = builtins.find((item) => item.pin.packageId === 'everdoor.dnd-2014');
  const dnd2024 = builtins.find((item) => item.pin.packageId === 'everdoor.dnd-2024');
  assert.ok(dnd2014 && dnd2024);
  assert.notEqual(dnd2014.pin.digest, dnd2024.pin.digest);
  await status(400, gm, '/campaigns', 'POST', {
    title: 'Mixed edition digest', rulesPin: { ...dnd2014.pin, digest: dnd2024.pin.digest },
  });
  const templates = new Map();
  for (const edition of [dnd2014, dnd2024]) {
    const form = edition.definition.forms[0];
    const payload = {
      name: edition.definition.name,
      pin: edition.pin,
      formId: form.id,
      values: { ...defaultRuleValues(form), level: 5, dexterity: 16, 'stealth-rank': 2 },
    };
    const { template } = await status(201, player, '/character-templates', 'POST', payload);
    templates.set(edition, template);
  }
  for (const [edition, other] of [[dnd2014, dnd2024], [dnd2024, dnd2014]]) {
    const { campaign } = await status(201, gm, '/campaigns', 'POST', { title: edition.definition.name, rulesPin: edition.pin });
    const campaignPath = '/campaigns/' + campaign.id;
    const { rulesLock } = await status(200, gm, campaignPath + '/rules-lock');
    assert.deepEqual(rulesLock.pin, edition.pin);
    const { invitation } = await status(201, gm, '/invitations', 'POST', { campaignId: campaign.id });
    await status(200, player, '/invitations/' + invitation + '/accept', 'POST');
    const enrol = (candidate, expected = 201) => status(expected, player, campaignPath + '/character-admissions', 'POST', {
      templateId: candidate.id, expectedTemplateRevision: candidate.revision,
    });
    const denied = await enrol(templates.get(other), 409);
    assert.equal(denied.error, 'RULESET_MISMATCH');
    const { admission } = await enrol(templates.get(edition));
    const accepted = await status(200, gm, campaignPath + '/character-admissions/' + admission.id + '/decision', 'POST', {
      expectedRevision: admission.revision, decision: 'APPROVE',
    });
    const characterPath = campaignPath + '/characters/' + accepted.admission.characterId;
    const { character } = await status(200, player, characterPath);
    assert.deepEqual(character.pin, edition.pin);
    assert.equal(character.derived['stealth-modifier'], 9);
    const actionPath = characterPath + '/rule-actions';
    const actions = (await status(200, player, actionPath)).actions;
    assert.equal(actions.find((entry) => entry.id === 'stealth-check').d20, true);
    const d20 = { advantage: true, disadvantage: false };
    const input = { actionId: 'stealth-check', expectedRevision: character.revision, mode: 'calculate', d20 };
    const key = randomUUID();
    const { run } = await status(201, player, actionPath, 'POST', input, key);
    assert.deepEqual(run.pin, edition.pin);
    assert.deepEqual(run.d20, d20);
    assert.equal(run.rolls.length, 2);
    assert.equal(run.score, Math.max(...run.rolls.map(({ value }) => value)) + 9);
    assert.deepEqual((await status(200, player, actionPath, 'POST', input, key)).run, run);
    const replay = await status(200, gm, actionPath + '/' + run.id + '/replay');
    assert.equal(replay.verified, true);
    assert.deepEqual(replay.input.d20, d20);
    await status(403, player, actionPath + '/' + run.id + '/replay');
    await status(409, gm, campaignPath + '/rules-lock', 'PUT', { expectedRevision: rulesLock.revision, pin: other.pin });
    const cancelled = await status(201, player, actionPath, 'POST', { ...input, d20: { ...d20, disadvantage: true } });
    assert.equal(cancelled.run.rolls.length, 1);
    assert.equal(cancelled.run.rolls[0].value + 9, cancelled.run.score);
  }
  pass();

  for (const edition of ['2014', '2024']) {
    step = 'R5.1 ' + edition + ' creation, approval, combat, recovery and replay';
    const revised = edition === '2024';
    const packageEntry = builtins.find(item => item.pin.packageId === 'everdoor.dnd-' + edition && item.pin.version === '0.2.0');
    assert.ok(packageEntry);
    const name = revised ? '2024 Paladin' : '2014 Fighter';
    const draftPath = '/character-creation-drafts';
    const payload = {
      name, edition, step: 13,
      profile: { biography: 'A new traveller at the lighthouse.', portrait: null, columns: 1 },
      choices: {
        classId: revised ? 'paladin' : 'fighter', originId: 'human', backgroundId: revised ? 'soldier' : 'acolyte',
        method: 'standard-array', strength: 15, dexterity: 13, constitution: 14, intelligence: 8, wisdom: 12, charisma: 10,
        classSkills: revised ? ['medicine', 'persuasion'] : ['athletics', 'history'],
        ...(revised && { speciesSkill: 'arcana', 'increase-strength': 2, 'increase-constitution': 1,
          preparedSpells: ['bless', 'cure-wounds'] }),
      },
    };
    const draft = await status(201, player, draftPath, 'POST', payload);
    await status(404, stranger, draftPath + '/' + draft.id);
    const finalization = draftPath + '/' + draft.id + '/finish';
    const finishKey = randomUUID();
    const finishInput = { expectedRevision: draft.revision };
    const { template } = await status(201, player, finalization, 'POST', finishInput, finishKey);
    assert.deepEqual((await status(200, player, finalization, 'POST', finishInput, finishKey)).template, template);
    assert.deepEqual(template.pin, packageEntry.pin);

    const { campaign } = await status(201, gm, '/campaigns', 'POST', { title: name, rulesPin: packageEntry.pin });
    const campaignPath = '/campaigns/' + campaign.id;
    const { invitation } = await status(201, gm, '/invitations', 'POST', { campaignId: campaign.id });
    await status(200, player, '/invitations/' + invitation + '/accept', 'POST');
    const { admission } = await status(201, player, campaignPath + '/character-admissions', 'POST', {
      templateId: template.id, expectedTemplateRevision: template.revision,
    });
    const accepted = await status(200, gm, campaignPath + '/character-admissions/' + admission.id + '/decision', 'POST', {
      expectedRevision: admission.revision, decision: 'APPROVE',
    });
    const sheet = campaignPath + '/characters/' + accepted.admission.characterId;
    const actions = sheet + '/rule-actions';
    const current = async () => (await status(200, player, sheet)).character;
    let initial = await current();
    assert.deepEqual(initial.pin, packageEntry.pin);
    assert.equal(initial.values['hit-points'], revised ? 14 : 12);
    assert.equal(initial.derived['armour-class'], revised ? 18 : 17);
    const inventory = sheet + '/inventory';
    const equipment = await status(200, player, inventory);
    assert.equal(equipment.items.find(item => item.equippedSlot === 'main-hand').spec.title, revised ? 'Longsword' : 'Greatsword');
    const armour = equipment.items.find(item => item.equippedSlot === 'armour');
    assert.equal(armour.spec.title, 'Chain Mail');
    if (revised) assert.equal(equipment.items.find(item => item.equippedSlot === 'off-hand').spec.title, 'Shield');
    const removed = await status(200, player, inventory, 'POST', { kind: 'unequip', id: armour.id, expectedVersion: armour.version });
    assert.equal(removed.effectiveValues['armour-class'], revised ? 13 : 12);
    const updatedArmour = removed.items.find(item => item.id === armour.id);
    const reequipped = await status(200, player, inventory, 'POST', {
      kind: 'equip', id: updatedArmour.id, expectedVersion: updatedArmour.version, slot: 'armour',
    });
    assert.equal(reequipped.effectiveValues['armour-class'], revised ? 18 : 17);
    const mainHand = reequipped.items.find(item => item.equippedSlot === 'main-hand');
    const emptyHand = await status(200, player, inventory, 'POST', { kind: 'unequip', id: mainHand.id, expectedVersion: mainHand.version });
    assert.equal((await status(200, player, actions)).actions.some(action => action.id === 'weapon-attack-strength'), false);
    await status(200, player, inventory, 'POST', { kind: 'equip', id: mainHand.id,
      expectedVersion: emptyHand.items.find(item => item.id === mainHand.id).version, slot: 'main-hand' });
    initial = await current();
    const exposed = (await status(200, player, actions)).actions;
    assert.equal(exposed.some(action => action.id === 'adjust-health'), false);
    assert.equal(exposed.some(action => action.id === 'cast-level-one-slot'), revised);
    assert.equal(exposed.find(action => action.id === 'weapon-attack-strength').manualDifficulty, 'armour-class');

    const attack = { actionId: 'weapon-attack-strength', expectedRevision: initial.revision, mode: 'calculate' };
    await status(422, player, actions, 'POST', attack);
    const { run: strike } = await status(201, player, actions, 'POST', { ...attack, difficulty: 0 });
    assert.equal(strike.score, strike.rolls[0].value + 5);
    assert.equal(strike.outcomeId, strike.rolls[0].value === 1 ? 'miss' : strike.rolls[0].value === 20 ? 'critical' : 'hit');
    assert.equal((await status(200, gm, actions + '/' + strike.id + '/replay')).verified, true);
    const { run: weaponDamage } = await status(201, player, actions, 'POST', {
      expectedRevision: initial.revision, mode: 'calculate', actionId: 'weapon-damage-strength',
    });
    assert.deepEqual(weaponDamage.rolls.map(roll => roll.sides), revised ? [8] : [6, 6]);
    assert.equal(weaponDamage.score, weaponDamage.rolls.reduce((sum, roll) => sum + roll.value, 3));
    assert.equal((await status(200, gm, actions + '/' + weaponDamage.id + '/replay')).verified, true);

    const damage = { actionId: 'adjust-health', expectedRevision: initial.revision, mode: 'confirm', difficulty: -3 };
    await status(403, player, actions, 'POST', damage);
    const { run: pending } = await status(201, gm, actions, 'POST', damage);
    assert.equal(pending.status, 'pending');
    assert.equal((await current()).values['hit-points'], initial.values['hit-points']);
    const confirmation = actions + '/' + pending.id + '/confirm';
    const confirmationInput = { expectedRevision: pending.expectedRevision };
    const confirmationKey = randomUUID();
    const applied = await status(200, gm, confirmation, 'POST', confirmationInput, confirmationKey);
    assert.deepEqual(await status(200, gm, confirmation, 'POST', confirmationInput, confirmationKey), applied);
    const hurt = await current();
    assert.equal(hurt.values['hit-points'], initial.values['hit-points'] - 3);

    if (revised) {
      const cast = { actionId: 'cast-level-one-slot', expectedRevision: hurt.revision, mode: 'apply' };
      await status(422, player, actions, 'POST', { ...cast, spellId: 'shield' });
      const castKey = randomUUID();
      const castInput = { ...cast, spellId: 'bless' };
      const castResult = await status(201, player, actions, 'POST', castInput, castKey);
      assert.equal(castResult.run.status, 'applied');
      assert.match(castResult.run.summary, /Bless/);
      assert.deepEqual(await status(200, player, actions, 'POST', castInput, castKey), castResult);
      assert.equal((await current()).values['spell-slots'], 1);
    } else {
      const { run: wind } = await status(201, player, actions, 'POST', {
        actionId: 'second-wind', expectedRevision: hurt.revision, mode: 'apply',
      });
      const fresh = await current();
      assert.equal(fresh.values['second-wind'], 0);
      assert.equal(fresh.values['hit-points'], Math.min(initial.values['hit-points'], hurt.values['hit-points'] + wind.rolls[0].value + 1));
    }
    const beforeRest = await current();
    await status(201, player, actions, 'POST', { actionId: 'long-rest', expectedRevision: beforeRest.revision, mode: 'apply' });
    const recovered = await current();
    assert.equal(recovered.values['hit-points'], initial.values['hit-points']);
    assert.equal(recovered.values[revised ? 'spell-slots' : 'second-wind'], revised ? 2 : 1);
    await status(404, stranger, actions);
    pass();
  }

  for (const edition of ['2014', '2024']) {
    step = 'R5.1 expanded ' + edition + ' pinned draft, real starting equipment and typed damage';
    const revised = edition === '2024';
    const packageEntry = builtins.find(item => item.pin.packageId === 'everdoor.dnd-' + edition && item.pin.version === '0.3.0');
    assert.ok(packageEntry);
    const name = revised ? 'Hill Beacon' : 'Stone Watch';
    const payload = {
      name, edition, packageVersion: '0.3.0', step: 13,
      profile: { biography: '', portrait: null, columns: 1 },
      choices: {
        classId: revised ? 'cleric' : 'barbarian', originId: 'dwarf', backgroundId: revised ? 'soldier' : 'acolyte',
        method: 'standard-array', strength: 15, dexterity: 14, constitution: 13, intelligence: 12, wisdom: 10, charisma: 8,
        classSkills: revised ? ['medicine', 'history'] : ['athletics', 'nature'], equipment: 'kit',
        ...(revised && { classFeature: 'protector', 'increase-strength': 2, 'increase-constitution': 1,
          cantrips: ['guidance', 'sacred-flame', 'thaumaturgy'], preparedSpells: ['bless', 'cure-wounds', 'guiding-bolt', 'sanctuary'] }),
      },
    };
    const draft = await status(201, player, '/character-creation-drafts', 'POST', payload);
    const sameDraft = '/character-creation-drafts/' + draft.id;
    await status(409, player, sameDraft, 'PATCH', { content: { ...payload, packageVersion: '0.2.0' }, expectedRevision: draft.revision });
    const { template } = await status(201, player, sameDraft + '/finish', 'POST', { expectedRevision: draft.revision });
    assert.deepEqual(template.pin, packageEntry.pin);
    const { campaign } = await status(201, gm, '/campaigns', 'POST', { title: name, rulesPin: packageEntry.pin });
    const camp = '/campaigns/' + campaign.id;
    const { invitation } = await status(201, gm, '/invitations', 'POST', { campaignId: campaign.id });
    await status(200, player, '/invitations/' + invitation + '/accept', 'POST');
    const { admission } = await status(201, player, camp + '/character-admissions', 'POST', {
      templateId: template.id, expectedTemplateRevision: template.revision,
    });
    const accepted = await status(200, gm, camp + '/character-admissions/' + admission.id + '/decision', 'POST', {
      expectedRevision: admission.revision, decision: 'APPROVE',
    });
    const sheet = camp + '/characters/' + accepted.admission.characterId;
    const actions = sheet + '/rule-actions';
    const current = async () => (await status(200, player, sheet)).character;
    const equipment = await status(200, player, sheet + '/inventory');
    assert.equal(equipment.items.find(item => item.equippedSlot === 'main-hand').spec.title, revised ? 'Mace' : 'Greataxe');
    assert.ok(equipment.items.find(item => item.equippedSlot === 'main-hand').spec.weight > 0);
    assert.equal(equipment.effectiveValues['armour-class'], revised ? 17 : 14);
    assert.equal(Object.hasOwn((await current()).values, 'damage-traits'), false);
    assert.equal((await status(200, gm, actions)).actions.find(entry => entry.id === 'adjust-health').typedDamage, true);
    if (!revised) {
      const { run } = await status(201, player, actions, 'POST', { actionId: 'start-rage', mode: 'confirm', expectedRevision: (await current()).revision });
      await status(200, player, actions + '/' + run.id + '/confirm', 'POST', { expectedRevision: run.expectedRevision });
      assert.equal((await current()).values.rage, 1);
    }
    const healthy = await current();
    assert.equal(healthy.values['hit-points'], revised ? 11 : 15);
    const damage = { actionId: 'adjust-health', expectedRevision: healthy.revision, mode: 'confirm', damageComponents: [
      { type: 'fire', amount: 3 }, { type: 'poison', amount: 5 }, { type: 'slashing', amount: 5 },
    ] };
    await status(403, player, actions, 'POST', damage);
    const { run: pending } = await status(201, gm, actions, 'POST', damage);
    assert.equal(pending.score, revised ? -10 : -7);
    assert.equal((await current()).values['hit-points'], healthy.values['hit-points']);
    const confirmInput = { expectedRevision: pending.expectedRevision }, confirmKey = randomUUID();
    const confirmPath = actions + '/' + pending.id + '/confirm';
    const resolution = await status(200, gm, confirmPath, 'POST', confirmInput, confirmKey);
    assert.deepEqual(await status(200, gm, confirmPath, 'POST', confirmInput, confirmKey), resolution);
    assert.equal((await current()).values['hit-points'], revised ? 1 : 8);
    const replay = await status(200, gm, actions + '/' + pending.id + '/replay');
    assert.equal(replay.verified, true);
    assert.deepEqual(replay.damage, { total: revised ? 10 : 7, breakdown: [
      { type: 'fire', original: 3, applied: 3 }, { type: 'poison', original: 5, applied: 2 },
      { type: 'slashing', original: 5, applied: revised ? 5 : 2 },
    ] });
    await status(403, player, actions + '/' + pending.id + '/replay');
    await status(404, stranger, actions);
    pass();

    step = 'R5.1 expanded ' + edition + ' wizard spellbook follows the approved equipment choice';
    const spellbook = ['burning-hands', 'charm-person', 'detect-magic', 'feather-fall', 'mage-armor', 'magic-missile'];
    for (const choice of revised ? ['kit', 'wealth'] : ['kit']) {
      const wizard = await status(201, player, '/character-creation-drafts', 'POST', {
        ...payload, name: 'Scribe ' + choice, choices: {
          classId: 'wizard', originId: 'human', backgroundId: revised ? 'soldier' : 'acolyte',
          method: 'standard-array', strength: 15, dexterity: 14, constitution: 13, intelligence: 12, wisdom: 10, charisma: 8,
          classSkills: ['arcana', 'history'], equipment: choice,
          cantrips: ['fire-bolt', 'mage-hand', 'light'], spellbook,
          preparedSpells: spellbook.slice(0, revised ? 4 : 2),
          ...(revised && { speciesSkill: 'sleight-of-hand', 'increase-strength': 2, 'increase-constitution': 1 }),
        },
      });
      const { template: wizardTemplate } = await status(201, player, '/character-creation-drafts/' + wizard.id + '/finish', 'POST',
        { expectedRevision: wizard.revision });
      const { admission: candidate } = await status(201, player, camp + '/character-admissions', 'POST',
        { templateId: wizardTemplate.id, expectedTemplateRevision: wizardTemplate.revision });
      const { admission: wizardApproved } = await status(200, gm, camp + '/character-admissions/' + candidate.id + '/decision', 'POST',
        { expectedRevision: candidate.revision, decision: 'APPROVE' });
      const wizardInventory = camp + '/characters/' + wizardApproved.characterId + '/inventory';
      const { items } = await status(200, player, wizardInventory);
      const books = items.filter(item => item.spec.title === 'Spellbook');
      assert.equal(books.length, choice === 'kit' ? 1 : 0);
      if (choice === 'kit') {
        assert.deepEqual({ quantity: books[0].quantity, slot: books[0].equippedSlot, category: books[0].spec.category,
          weight: books[0].spec.weight }, { quantity: 1, slot: null, category: 'supply', weight: 3 });
        assert.deepEqual(books[0].spec.rulesPin, packageEntry.pin);
        const { items: reopened } = await status(200, gm, wizardInventory);
        assert.equal(reopened.find(item => item.spec.title === 'Spellbook').id, books[0].id);
      }
    }
    pass();
  }
} finally {
  for (const socket of sockets) socket.disconnect();
  await app.close();
  await rm(uploads, { recursive: true, force: true });
}
