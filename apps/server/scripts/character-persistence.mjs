import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, copyFile, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:net';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';
import { io } from 'socket.io-client';
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { doorIllustrations } from '@nri/contracts/campaign-doors';
import { loadBuiltInCharacterPackages, emberGuildExample, tideSurveyExample } from '../dist/modules/characters/builtInPackages.js';

const url = new URL(process.env.DATABASE_URL);
assert.equal(url.pathname, '/nri_character_test', 'Use a fresh isolated character integration database');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), 'Use a loopback database');
assert.equal(process.env.NODE_ENV, 'test');
const pool = new pg.Pool({ connectionString: url.href });
const lab = await mkdtemp(join(tmpdir(), 'nri-character-integration-'));
const catalog = loadBuiltInCharacterPackages();
assert.ok(catalog.ok);
const ember = catalog.value.get('everdoor.ember-guild', '1.0.0').pin;
const tide = catalog.value.get('everdoor.tide-survey', '1.0.0').pin;
const templateInput = { name: 'Warden', pin: ember, ...emberGuildExample };
const hash = (key) => createHash('sha256').update(key).digest('hex');
const group = (message) => console.log('PASS ' + message);
let child;
let base;
let origin;
const wires = [];

async function startApi() {
  const listener = createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const { port } = listener.address();
  await new Promise((done) => listener.close(done));
  base = origin = 'http://127.0.0.1:' + port;
  child = spawn(process.execPath, ['dist/index.js'], {
    env: { ...process.env, DATABASE_URL: url.href, PORT: String(port), HOST: '127.0.0.1', WEB_ORIGIN: origin,
      UPLOAD_DIR: join(lab, 'uploads'), LOG_LEVEL: 'error' }, stdio: ['ignore', 'ignore', 'inherit'],
  });
  for (let attempt = 0; attempt < 60; attempt++) {
    if (child.exitCode !== null) throw new Error('API exited before readiness');
    try { if ((await fetch(base + '/api/ready', { signal: AbortSignal.timeout(500) })).ok) return; } catch {}
    await delay(100);
  }
  throw new Error('API did not become ready');
}

async function stopApi() {
  if (child && child.exitCode === null && child.signalCode === null) {
    const stopped = once(child, 'exit');
    child.kill();
    await stopped;
  }
  child = undefined;
}

async function account(label) {
  const id = randomUUID();
  const token = randomUUID();
  await pool.query('insert into users (id,email,password_hash,display_name) values ($1,$2,$3,$4)',
    [id, label + '-' + id + '@example.invalid', 'fixture', label]);
  await pool.query("insert into user_sessions (user_id,token_hash,expires_at) values ($1,$2,now()+interval '1 hour')", [id, hash(token)]);
  return { id, cookie: 'nri_session=' + token };
}

async function request(actor, path, method = 'GET', payload, key = randomUUID()) {
  const response = await fetch(base + '/api' + path, {
    method, headers: { origin, ...(actor && { cookie: actor.cookie }), ...(key && { 'idempotency-key': key }),
      ...(payload !== undefined && { 'content-type': 'application/json' }) },
    ...(payload !== undefined && { body: JSON.stringify(payload) }),
    signal: AbortSignal.timeout(15000),
  });
  return { status: response.status, data: response.status === 204 ? null : await response.json() };
}

async function expectStatus(status, ...args) {
  const r = await request(...args);
  assert.equal(r.status, status, JSON.stringify({ path: args[1], expected: status, actual: r }));
  return r.data;
}

async function invite(leader, campaignId) {
  return (await expectStatus(201, leader, '/invitations', 'POST', { campaignId })).invitation;
}
function accept(token, player) { return expectStatus(200, player, '/invitations/' + token + '/accept', 'POST'); }
function decide(leader, path, revision = 1, decision = 'APPROVE', key) {
  return request(leader, path + '/decision', 'POST', { expectedRevision: revision, decision }, key);
}
async function observeCharacters(actor, campaignId, role) {
  const socket = io(base, { transports: ['websocket'], autoConnect: false, reconnection: false, timeout: 5000,
    extraHeaders: { cookie: actor.cookie, origin } });
  const changes = [];
  socket.on('character:changed', (change) => changes.push(change));
  wires.push(socket);
  socket.connect();
  await Promise.race([once(socket, 'connect'), once(socket, 'connect_error').then(([error]) => { throw error; })]);
  assert.deepEqual(await socket.timeout(5000).emitWithAck('campaign:join', campaignId), { ok: true, role });
  return changes;
}
async function expectCharacterEvent(changes, next, campaignId) {
  for (let attempt = 0; attempt < 100 && changes.length < next; attempt += 1) await delay(20);
  assert.deepEqual(changes[next - 1], { campaignId });
}
async function waitForCampaignLocks(count) {
  for (let i = 0; i < 100; i++) {
    const { rows } = await pool.query("select 1 from pg_stat_activity where datname=current_database() and wait_event_type='Lock' and query like '%campaigns%' and query like '%for update%'");
    if (rows.length >= count) return;
    await delay(20);
  }
  assert.fail('API did not wait for the campaign row lock');
}

async function race(campaignId, first, second) {
  const line = await pool.connect();
  let pending;
  let concurrent;
  try {
    await line.query('begin');
    await line.query('select id from campaigns where id=$1 for update', [campaignId]);
    pending = first();
    pending.catch(() => {});
    await waitForCampaignLocks(1);
    concurrent = second();
    concurrent.catch(() => {});
    await waitForCampaignLocks(2);
    await line.query('commit');
    return await Promise.all([pending, concurrent]);
  } finally {
    await line.query('rollback');
    line.release();
    await Promise.allSettled([pending, concurrent]);
  }
}

try {
  const source = resolve('drizzle');
  const journal = JSON.parse(await readFile(join(source, 'meta', '_journal.json'), 'utf8'));
  const persistenceIndex = journal.entries.findIndex(({ tag }) => tag === '0023_character_persistence');
  assert.equal(persistenceIndex, 23, 'Character persistence migration must follow scene geometry');
  assert.equal((await pool.query("select to_regclass('public.campaigns') as present")).rows[0].present, null, 'Database must initially be empty');

  const prior = join(lab, 'prior');
  await mkdir(join(prior, 'meta'), { recursive: true });
  const history = journal.entries.slice(0, persistenceIndex);
  await Promise.all(history.map(({ tag }) => copyFile(join(source, tag + '.sql'), join(prior, tag + '.sql'))));
  await writeFile(join(prior, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: history }));
  await migrate(drizzle(pool), { migrationsFolder: prior });
  const legacyOwner = await account('Legacy');
  const { rows: [legacy] } = await pool.query("insert into campaigns(owner_id,title) values ($1,'Existing campaign') returning *", [legacyOwner.id]);
  const { rows: [legacyMembership] } = await pool.query(
    "insert into campaign_memberships(campaign_id,user_id,role) values ($1,$2,'OWNER') returning *", [legacy.id, legacyOwner.id]);
  const { rows: [legacyScene] } = await pool.query("insert into scenes(campaign_id,title) values ($1,'Existing scene') returning *", [legacy.id]);
  await migrate(drizzle(pool), { migrationsFolder: source });
  await migrate(drizzle(pool), { migrationsFolder: source });
  let legacyDoorHash = 0;
  for (const character of legacy.id) legacyDoorHash = (Math.imul(legacyDoorHash, 31) + character.charCodeAt(0)) >>> 0;
  const legacyDoorIndex = legacyDoorHash % doorIllustrations.length;
  const legacyDoorColors = ['#ffc87e', '#ca98f8', '#f9d99d', '#a7edf2', '#fa9ac6', '#ffd794'];
  assert.deepEqual((await pool.query('select * from campaigns where id=$1', [legacy.id])).rows[0],
    { ...legacy, lobby_version: 1, lobby_playing: false, lobby_scene_first: true, door_version: 1, tabletop_mode: null,
      door_settings: { mode: 'illustrated', genre: null, illustration: doorIllustrations[legacyDoorIndex],
        lightColor: legacyDoorColors[legacyDoorIndex], lightIntensity: 100 } });
  assert.deepEqual((await pool.query('select * from campaign_memberships where campaign_id=$1 and user_id=$2', [legacy.id, legacyOwner.id])).rows[0],
    { ...legacyMembership, lobby_ready: false });
  assert.deepEqual((await pool.query('select * from scenes where id=$1', [legacyScene.id])).rows[0],
    { ...legacyScene, projection: 'TOP_DOWN' });
  assert.equal((await pool.query('select count(*)::int as n from drizzle.__drizzle_migrations')).rows[0].n, journal.entries.length);
  group('0022 → current migration upgrade preserves legacy rows and migration rerun is a no-op');

  await startApi();
  const owner = await account('Owner');
  const player = await account('Player');
  const observer = await account('Observer');
  const gm = await account('GM');
  const campaign = async (title) => (await expectStatus(201, owner, '/campaigns', 'POST', { title, description: '' })).campaign.id;
  const east = await campaign('East');
  const west = await campaign('West');
  const eastPath = '/campaigns/' + east;
  const westPath = '/campaigns/' + west;
  const eastInvite = await invite(owner, east);
  await accept(eastInvite, player);
  await accept(eastInvite, observer);
  await accept(eastInvite, gm);
  await pool.query("update campaign_memberships set role='GM' where campaign_id=$1 and user_id=$2", [east, gm.id]);
  await accept(await invite(owner, west), player);
  const templates = '/character-templates';
  assert.deepEqual(await expectStatus(401, null, templates), { error: 'UNAUTHENTICATED' });
  assert.deepEqual(await expectStatus(401, null, '/character-packages'), { error: 'UNAUTHENTICATED' });
  const { items: starters } = await expectStatus(200, player, '/character-packages');
  assert.deepEqual(starters.map(({ label, pin }) => [label, pin]), [['Ember Guild', ember], ['Tide Survey', tide]]);
  assert.ok(starters.every(({ form }) => form.fields.every((field) => !('formula' in field))));
  assert.deepEqual(starters[1].values, tideSurveyExample.values);
  assert.deepEqual(await expectStatus(200, owner, eastPath + '/rules-lock'), { rulesLock: null });
  await expectStatus(400, player, templates, 'POST', templateInput, null);
  await expectStatus(413, player, templates, 'POST', { ...templateInput, name: 'x'.repeat(33_000) });
  await expectStatus(400, player, templates, 'POST', { ...templateInput, derived: {} });
  assert.equal((await expectStatus(422, player, templates, 'POST', { ...templateInput, values: { ...templateInput.values, embers: 999 } })).error, 'INVALID_CHARACTER_STATE');
  assert.equal((await expectStatus(422, player, templates, 'POST', { ...templateInput, pin: { ...ember, digest: '0'.repeat(64) } })).error, 'INVALID_PACKAGE_PIN');
  await expectStatus(422, player, templates, 'POST', { ...templateInput, pin: { ...ember, packageId: 'everdoor.missing' } });

  const templateKey = randomUUID();
  const { template } = await expectStatus(201, player, templates, 'POST', templateInput, templateKey);
  assert.equal((await expectStatus(200, player, templates, 'POST', templateInput, templateKey)).template.id, template.id);
  assert.equal((await expectStatus(409, player, templates, 'POST', { ...templateInput, name: 'Different' }, templateKey)).error, 'IDEMPOTENCY_CONFLICT');
  const lostKey = randomUUID();
  const lost = await fetch(base + '/api' + templates, {
    method: 'POST', headers: { origin, cookie: player.cookie, 'idempotency-key': lostKey, 'content-type': 'application/json' },
    body: JSON.stringify({ ...templateInput, name: 'Lost response' }), signal: AbortSignal.timeout(15000),
  });
  assert.equal(lost.status, 201);
  await lost.body.cancel();
  const recovered = (await expectStatus(200, player, templates, 'POST', { ...templateInput, name: 'Lost response' }, lostKey)).template;
  assert.equal((await pool.query("select count(*)::int as n from character_templates where owner_user_id=$1 and name='Lost response'", [player.id])).rows[0].n, 1);
  const { template: secondTemplate } = await expectStatus(201, player, templates, 'POST', { name: 'Surveyor', pin: tide, ...tideSurveyExample });
  await expectStatus(404, observer, templates + '/' + template.id);
  await expectStatus(404, observer, templates + '/' + template.id, 'PATCH', { expectedRevision: 1, name: 'Other' });
  const firstPage = await expectStatus(200, player, templates + '?limit=1');
  assert.equal(firstPage.items.length, 1);
  const nextPage = await expectStatus(200, player, templates + '?limit=1&cursor=' + firstPage.nextCursor);
  assert.equal(nextPage.items.length, 1);
  assert.notEqual(firstPage.items[0].id, nextPage.items[0].id);
  await expectStatus(400, player, templates + '?limit=101');
  await pool.query("update rest_operation_receipts set created_at=now()-interval '91 days', expires_at=now()-interval '1 day' where request_id=$1", [lostKey]);
  assert.notEqual((await expectStatus(201, player, templates, 'POST', { ...templateInput, name: 'Lost response' }, lostKey)).template.id, recovered.id);
  await pool.query("update character_templates set digest=repeat('0',64) where id=$1", [secondTemplate.id]);
  assert.deepEqual(await expectStatus(503, player, templates + '/' + secondTemplate.id), { error: 'PINNED_PACKAGE_UNAVAILABLE' });
  await pool.query("update character_templates set digest=$1, package_id='everdoor.removed' where id=$2", [tide.digest, secondTemplate.id]);
  await expectStatus(503, player, templates + '/' + secondTemplate.id);
  await pool.query('update character_templates set package_id=$1 where id=$2', [tide.packageId, secondTemplate.id]);
  group('two packages, strict input, body limit, exact pins, pagination, template privacy and receipts');

  const admissionRequest = { templateId: template.id, expectedTemplateRevision: 1 };
  const submit = (actor, path, input = admissionRequest, key) => request(actor, path + '/character-admissions', 'POST', input, key);
  const set = (actor, path, pin, expectedRevision = null) => request(actor, path + '/rules-lock', 'PUT', { pin, expectedRevision });
  assert.equal((await submit(player, eastPath)).data.error, 'RULESET_REQUIRED');
  assert.equal((await set(player, eastPath, ember)).status, 403);
  assert.equal((await set(gm, eastPath, ember)).status, 201);
  assert.equal((await set(owner, westPath, tide)).status, 201);
  assert.equal((await submit(player, westPath)).data.error, 'RULESET_MISMATCH');
  assert.equal((await set(owner, westPath, ember, 1)).status, 200);
  const submitKey = randomUUID();
  const first = await submit(player, eastPath, admissionRequest, submitKey);
  assert.equal(first.status, 201);
  const eastAdmission = first.data.admission;
  assert.equal((await submit(player, eastPath)).data.error, 'PENDING_ADMISSION_EXISTS');
  assert.equal((await set(owner, eastPath, tide, 1)).data.error, 'RULESET_LOCKED');
  const westFirst = await submit(player, westPath);
  assert.equal(westFirst.status, 201);
  const westAdmission = westFirst.data.admission;
  const update = { expectedRevision: 1, name: 'Warden changed', values: { ...template.values, resolve: 8 } };
  await expectStatus(200, player, templates + '/' + template.id, 'PATCH', update);
  assert.equal((await expectStatus(409, player, templates + '/' + template.id, 'PATCH', update)).error, 'REVISION_CONFLICT');
  assert.equal((await submit(player, eastPath, admissionRequest, submitKey)).data.admission.name, 'Warden');
  assert.equal((await submit(player, eastPath)).data.error, 'REVISION_CONFLICT');
  await expectStatus(404, observer, eastPath + '/character-admissions/' + eastAdmission.id);
  await expectStatus(404, gm, eastPath + '/character-admissions/' + westAdmission.id);
  assert.deepEqual((await expectStatus(200, observer, eastPath + '/character-admissions')).items, []);
  const eastDecision = eastPath + '/character-admissions/' + eastAdmission.id;
  const westDecision = westPath + '/character-admissions/' + westAdmission.id;
  await pool.query("alter table character_admissions add constraint fixture_block_approval check (status <> 'APPROVED') not valid");
  assert.equal((await decide(gm, eastDecision)).status, 500);
  assert.equal((await pool.query('select count(*)::int as n from characters where admission_id=$1', [eastAdmission.id])).rows[0].n, 0);
  assert.equal((await expectStatus(200, gm, eastDecision)).admission.status, 'PENDING');
  await pool.query('alter table character_admissions drop constraint fixture_block_approval');

  const approveKey = randomUUID();
  const approvals = await Promise.all([decide(gm, eastDecision, 1, 'APPROVE', approveKey), decide(gm, eastDecision, 1, 'APPROVE', approveKey)]);
  assert.deepEqual(approvals.map(({ status }) => status), [200, 200]);
  const eastCharacter = approvals[0].data.admission.characterId;
  assert.equal(approvals[1].data.admission.characterId, eastCharacter);
  assert.equal((await decide(gm, eastDecision)).status, 409);
  assert.equal((await pool.query("select count(*)::int as n from audit_events where action='character.admission.decide' and target_id=$1", [eastAdmission.id])).rows[0].n, 1);
  const westCharacter = (await decide(owner, westDecision)).data.admission.characterId;
  assert.notEqual(eastCharacter, westCharacter);
  const eastSheet = eastPath + '/characters/' + eastCharacter;
  const westSheet = westPath + '/characters/' + westCharacter;
  const sheet = (await expectStatus(200, player, eastSheet)).character;
  assert.equal(sheet.name, 'Warden');
  assert.deepEqual(sheet.derived, { ward: 7 });
  await expectStatus(404, player, westPath + '/characters/' + eastCharacter);
  await expectStatus(404, observer, eastSheet);
  await expectStatus(404, observer, eastSheet + '/owner', 'PATCH', { expectedRevision: 1, ownerUserId: observer.id });
  await expectStatus(403, player, eastSheet + '/owner', 'PATCH', { expectedRevision: 1, ownerUserId: player.id });
  await expectStatus(403, player, eastPath + '/characters', 'POST', { name: 'NPC', ...emberGuildExample });
  const { character: npc } = await expectStatus(201, gm, eastPath + '/characters', 'POST', { name: 'NPC', ...emberGuildExample });
  assert.equal(npc.ownerUserId, null);
  await expectStatus(422, gm, eastPath + '/characters/' + npc.id + '/owner', 'PATCH', { expectedRevision: 1, ownerUserId: player.id });
  group('campaign compatibility, immutable snapshot, rollback after insert, concurrent approval, one audit, independent PCs and NPC');

  await expectStatus(200, owner, eastSheet + '/archive', 'PATCH', { expectedRevision: 1, archived: true });
  await expectStatus(404, player, eastSheet);
  assert.ok(!('characterId' in (await expectStatus(200, player, eastDecision)).admission));
  const secondSubmission = await submit(player, eastPath, { ...admissionRequest, expectedTemplateRevision: 2 });
  assert.equal(secondSubmission.status, 201);
  const pendingPath = eastPath + '/character-admissions/' + secondSubmission.data.admission.id;
  const removePath = eastPath + '/members/' + player.id;
  await pool.query('alter table characters add constraint fixture_block_revoke check (owner_user_id is not null) not valid');
  await expectStatus(500, owner, removePath, 'DELETE');
  assert.equal((await expectStatus(200, player, pendingPath)).admission.status, 'PENDING');
  assert.equal((await expectStatus(200, gm, eastSheet)).character.ownerUserId, player.id);
  await pool.query('alter table characters drop constraint fixture_block_revoke');
  const removalRace = await race(east, () => request(owner, removePath, 'DELETE'), () => decide(gm, pendingPath));
  assert.deepEqual(removalRace.map(({ status }) => status), [204, 409]);
  assert.equal((await expectStatus(200, gm, pendingPath)).admission.decisionReason, 'MEMBERSHIP_REVOKED');
  assert.equal((await expectStatus(200, gm, eastSheet)).character.ownerUserId, null);
  assert.equal((await expectStatus(200, gm, eastSheet)).character.revision, 3);
  assert.equal((await expectStatus(200, player, westSheet)).character.ownerUserId, player.id);
  await expectStatus(404, player, eastDecision);
  assert.equal((await submit(player, eastPath, admissionRequest, submitKey)).status, 404);
  const newInvite = await invite(owner, east);
  await accept(newInvite, player);
  await expectStatus(404, player, eastSheet);
  assert.ok(!('characterId' in (await expectStatus(200, player, eastDecision)).admission));
  assert.ok(!('characterId' in (await submit(player, eastPath, admissionRequest, submitKey)).data.admission));
  await expectStatus(404, player, eastSheet);
  await expectStatus(200, gm, eastSheet + '/archive', 'PATCH', { expectedRevision: 3, archived: false });
  await expectStatus(404, player, eastSheet);
  await expectStatus(200, gm, eastSheet + '/owner', 'PATCH', { expectedRevision: 4, ownerUserId: player.id });
  await expectStatus(409, gm, eastSheet + '/owner', 'PATCH', { expectedRevision: 4, ownerUserId: observer.id });
  await expectStatus(200, player, eastSheet);
  const departure = await race(east, () => request(owner, removePath, 'DELETE'),
    () => request(gm, eastSheet + '/owner', 'PATCH', { expectedRevision: 6, ownerUserId: player.id }));
  assert.deepEqual(departure.map(({ status }) => status), [204, 422]);
  await accept(newInvite, player);
  const third = await submit(player, eastPath, { ...admissionRequest, expectedTemplateRevision: 2 });
  assert.equal(third.status, 201);
  const thirdDecision = eastPath + '/character-admissions/' + third.data.admission.id;
  const approvalBeforeRemoval = await race(east, () => decide(gm, thirdDecision), () => request(owner, removePath, 'DELETE'));
  assert.deepEqual(approvalBeforeRemoval.map(({ status }) => status), [200, 204]);
  const thirdCharacter = (await expectStatus(200, gm, thirdDecision)).admission.characterId;
  assert.equal((await expectStatus(200, gm, eastPath + '/characters/' + thirdCharacter)).character.ownerUserId, null);
  await accept(newInvite, player);
  const assignmentBeforeRemoval = await race(east,
    () => request(gm, eastSheet + '/owner', 'PATCH', { expectedRevision: 6, ownerUserId: player.id }),
    () => request(owner, removePath, 'DELETE'));
  assert.deepEqual(assignmentBeforeRemoval.map(({ status }) => status), [200, 204]);
  const acceptPath = '/invitations/' + newInvite + '/accept';
  await accept(newInvite, player);
  const acceptanceBeforeRemoval = await race(east,
    () => request(player, acceptPath, 'POST'), () => request(owner, removePath, 'DELETE'));
  assert.deepEqual(acceptanceBeforeRemoval.map(({ status }) => status), [200, 204]);
  await expectStatus(404, player, eastDecision);
  await accept(newInvite, player);
  const acceptanceAfterRemoval = await race(east,
    () => request(owner, removePath, 'DELETE'), () => request(player, acceptPath, 'POST'));
  assert.deepEqual(acceptanceAfterRemoval.map(({ status }) => status), [204, 200]);
  assert.ok(!('characterId' in (await expectStatus(200, player, eastDecision)).admission));
  const cancelled = await submit(player, eastPath, { ...admissionRequest, expectedTemplateRevision: 2 });
  const cancelledPath = eastPath + '/character-admissions/' + cancelled.data.admission.id;
  assert.equal((await decide(player, cancelledPath, 1, 'CANCEL')).data.admission.status, 'CANCELLED');
  const rejected = await submit(player, eastPath, { ...admissionRequest, expectedTemplateRevision: 2 });
  assert.equal((await decide(gm, eastPath + '/character-admissions/' + rejected.data.admission.id, 1, 'REJECT')).data.admission.status, 'REJECTED');
  group('revocation before and after approval, archived owner revocation, rejoin, explicit assignment, stale revision and safe replay');

  const copy = (await expectStatus(201, owner, eastPath + '/duplicate', 'POST')).campaign.id;
  assert.deepEqual(await expectStatus(200, owner, '/campaigns/' + copy + '/rules-lock'), { rulesLock: null });
  assert.deepEqual((await expectStatus(200, owner, '/campaigns/' + copy + '/characters')).items, []);
  assert.deepEqual((await expectStatus(200, owner, '/campaigns/' + copy + '/character-admissions')).items, []);
  await expectStatus(200, owner, eastPath + '/archive', 'PUT');
  await expectStatus(404, gm, eastSheet);
  await expectStatus(200, owner, eastPath + '/restore', 'PUT');
  await expectStatus(200, gm, eastSheet);
  await expectStatus(404, player, eastSheet);

  const { character: original, form: ownerForm, canEditName } = await expectStatus(200, player, westSheet + '/sheet');
  assert.equal(canEditName, true);
  assert.equal(ownerForm.id, 'guild-member');
  assert.deepEqual(ownerForm.fields.filter(({ editable }) => editable).map(({ id }) => id), ['resolve', 'wardcraft', 'embers']);
  assert.ok(ownerForm.fields.every((field) => !('formula' in field)));
  assert.deepEqual(original.derived, { ward: 7 });
  assert.deepEqual(await expectStatus(404, observer, westSheet + '/sheet'), { error: 'NOT_FOUND' });
  assert.deepEqual(await expectStatus(404, owner, eastPath + '/characters/' + westCharacter + '/sheet'), { error: 'NOT_FOUND' });
  assert.equal((await expectStatus(200, owner, westSheet + '/sheet')).form.fields[0].editable, true);
  const readSheetResponse = await fetch(base + '/api' + westSheet + '/sheet', { headers: { origin, cookie: player.cookie } });
  assert.equal(readSheetResponse.headers.get('cache-control'), 'no-store');
  await readSheetResponse.body.cancel();
  const playerEdit = { expectedRevision: 1, name: 'Harbor Warden', values: { resolve: 6, embers: 0 } };
  await expectStatus(400, player, westSheet, 'PATCH', playerEdit, null);
  assert.deepEqual(await expectStatus(403, player, westSheet, 'PATCH', { expectedRevision: 1, values: { resolve: 6, calling: 'scribe' } }),
    { error: 'FORBIDDEN' });
  assert.deepEqual(await expectStatus(403, owner, westSheet, 'PATCH', { expectedRevision: 1, values: { ward: 13 } }),
    { error: 'FORBIDDEN' });
  assert.equal((await expectStatus(422, owner, westSheet, 'PATCH', { expectedRevision: 1, values: { unknown: 2 } })).error,
    'INVALID_CHARACTER_STATE');
  assert.equal((await expectStatus(422, player, westSheet, 'PATCH', { expectedRevision: 1, values: { resolve: 9 } })).error,
    'INVALID_CHARACTER_STATE');
  assert.deepEqual((await expectStatus(200, player, westSheet)).character, original);
  const playerEditKey = randomUUID();
  const { character: edited } = await expectStatus(200, player, westSheet, 'PATCH', playerEdit, playerEditKey);
  assert.equal(edited.revision, 2);
  assert.equal(edited.name, 'Harbor Warden');
  assert.deepEqual(edited.values, { calling: 'warden', resolve: 6, wardcraft: 3, embers: 0 });
  assert.deepEqual(edited.derived, { ward: 9 });
  assert.deepEqual((await expectStatus(200, player, westSheet, 'PATCH', playerEdit, playerEditKey)).character, edited);
  assert.deepEqual(await expectStatus(409, player, westSheet, 'PATCH', playerEdit), { error: 'REVISION_CONFLICT' });
  assert.deepEqual(await expectStatus(409, player, westSheet, 'PATCH', { ...playerEdit, name: 'Other' }, playerEditKey),
    { error: 'IDEMPOTENCY_CONFLICT' });
  const simultaneousEdits = await race(west,
    () => request(owner, westSheet, 'PATCH', { expectedRevision: 2, values: { calling: 'scribe' } }),
    () => request(player, westSheet, 'PATCH', { expectedRevision: 2, values: { wardcraft: 5 } }));
  assert.deepEqual(simultaneousEdits.map(({ status }) => status), [200, 409]);
  const { rows: audit } = await pool.query("select actor_id,detail from audit_events where target_id=$1 and action='character.sheet.update' order by created_at",
    [westCharacter]);
  assert.deepEqual(audit, [{ actor_id: player.id, detail: '' }, { actor_id: owner.id, detail: '' }]);
  assert.equal((await expectStatus(200, player, templates + '/' + template.id)).template.values.resolve, 8);
  assert.equal((await expectStatus(200, player, westDecision)).admission.values.resolve, 4);
  await expectStatus(200, owner, westSheet + '/archive', 'PATCH', { expectedRevision: 3, archived: true });
  await expectStatus(404, player, westSheet + '/sheet');
  await expectStatus(404, player, westSheet, 'PATCH', playerEdit, playerEditKey);
  const archived = await expectStatus(200, owner, westSheet + '/sheet');
  assert.equal(archived.canEditName, false);
  assert.ok(archived.form.fields.every(({ editable }) => !editable));
  assert.deepEqual(await expectStatus(409, owner, westSheet, 'PATCH', { expectedRevision: 4, name: 'Archived edit' }),
    { error: 'INVALID_TRANSITION' });
  await expectStatus(200, owner, westSheet + '/archive', 'PATCH', { expectedRevision: 4, archived: false });
  const tideCampaign = await campaign('Tide Sheet');
  const tidePath = '/campaigns/' + tideCampaign;
  const tideInvite = await invite(owner, tideCampaign);
  await accept(tideInvite, player);
  await accept(tideInvite, observer);
  assert.equal((await set(owner, tidePath, tide)).status, 201);
  const tideSubmission = await submit(player, tidePath, { templateId: secondTemplate.id, expectedTemplateRevision: 1 });
  assert.equal(tideSubmission.status, 201);
  const tideAdmission = await decide(owner, tidePath + '/character-admissions/' + tideSubmission.data.admission.id);
  const tideSheet = tidePath + '/characters/' + tideAdmission.data.admission.characterId;
  const tideKey = randomUUID();
  const tideEdit = { expectedRevision: 1, values: { station: 'Lido', anchored: false, signal: -2, charge: 8 } };
  const { character: editedSurvey } = await expectStatus(200, player, tideSheet, 'PATCH', tideEdit, tideKey);
  assert.deepEqual(editedSurvey.values, { station: 'Lido', anchored: false, signal: -2, charge: 8, drift: 3 });
  assert.deepEqual(editedSurvey.derived, { balance: 5, margin: -2 });
  await expectStatus(403, player, tideSheet, 'PATCH', { expectedRevision: 2, values: { drift: 0 } });

  const { scene: tokenScene } = await expectStatus(201, owner, '/scenes', 'POST', { campaignId: tideCampaign, title: 'Tide Placements' });
  const makePlacement = async (label) => {
    const { token } = await expectStatus(201, owner, '/tokens', 'POST', { name: label, sceneId: tokenScene.id, x: 1, y: 1 });
    const owned = await expectStatus(200, owner, '/tokens/' + token.id + '/owner', 'POST', { ownerUserId: player.id });
    return { token: owned.token, path: tidePath + '/tokens/' + token.id + '/character' };
  };
  const a = await makePlacement('Survey lead');
  const b = await makePlacement('Survey spare');
  const bind = (key = randomUUID(), characterId = editedSurvey.id) => request(owner, a.path, 'PATCH', {
    characterId, expectedTokenVersion: a.token.version,
  }, key);
  assert.deepEqual(await expectStatus(200, player, a.path), { tokenVersion: a.token.version, linked: false, sheet: null });
  await expectStatus(403, player, a.path, 'PATCH', { characterId: editedSurvey.id, expectedTokenVersion: a.token.version });
  assert.deepEqual(await expectStatus(404, observer, a.path), { error: 'NOT_FOUND' });
  assert.equal((await bind(randomUUID(), westCharacter)).status, 404);
  const [playerChanges, observerChanges, managerChanges] = await Promise.all([
    observeCharacters(player, tideCampaign, 'PLAYER'), observeCharacters(observer, tideCampaign, 'PLAYER'),
    observeCharacters(owner, tideCampaign, 'OWNER'),
  ]);
  const bindingKey = randomUUID();
  const linked = await bind(bindingKey);
  assert.equal(linked.status, 200);
  assert.equal(linked.data.tokenVersion, a.token.version + 1);
  assert.equal(linked.data.sheet.character.id, editedSurvey.id);
  assert.deepEqual(await bind(bindingKey), linked);
  assert.equal((await bind()).data.error, 'REVISION_CONFLICT');
  await expectCharacterEvent(playerChanges, 1, tideCampaign);
  await expectCharacterEvent(managerChanges, 1, tideCampaign);
  assert.deepEqual(observerChanges, []);
  const { tokenVersion: bVersion } = await expectStatus(200, owner, b.path, 'PATCH', {
    characterId: editedSurvey.id, expectedTokenVersion: b.token.version,
  });
  await expectCharacterEvent(playerChanges, 2, tideCampaign);
  await expectCharacterEvent(managerChanges, 2, tideCampaign);
  for (const actor of [player, observer, owner]) {
    const tokens = await expectStatus(200, actor, '/scenes/' + tokenScene.id + '/tokens');
    const token = tokens.find(({ id }) => id === a.token.id);
    assert.ok(token);
    assert.ok(!JSON.stringify(token).includes(editedSurvey.id));
    assert.ok(!('characterId' in token));
    assert.deepEqual(token.resources, [null, null]);
  }
  assert.deepEqual(await expectStatus(409, owner, '/tokens/' + a.token.id + '/resources/adjust', 'POST',
    { resourceIndex: 0, delta: 1, expectedVersion: linked.data.tokenVersion }), { error: 'RESOURCE_LINKED' });
  assert.deepEqual(await expectStatus(409, owner, '/tokens/' + a.token.id, 'PATCH',
    { resources: a.token.resources, expectedVersion: linked.data.tokenVersion }), { error: 'RESOURCE_LINKED' });

  const resourceKey = randomUUID();
  const adjustment = { expectedCharacterId: editedSurvey.id, expectedRevision: 2, fieldId: 'charge', delta: -1 };
  const adjustmentRoute = (placement) => placement.path + '/resources/adjust';
  await expectStatus(404, observer, adjustmentRoute(a), 'POST', adjustment);
  await expectStatus(422, player, adjustmentRoute(a), 'POST', { ...adjustment, fieldId: 'signal' });
  await expectStatus(404, player, adjustmentRoute(a), 'POST', { ...adjustment, expectedCharacterId: westCharacter });
  await expectStatus(403, player, adjustmentRoute(a), 'POST', { ...adjustment, fieldId: 'drift' });
  assert.deepEqual(await expectStatus(409, player, adjustmentRoute(a), 'POST', { ...adjustment, delta: 1 }), { error: 'RESOURCE_LIMIT' });
  const placementsRace = await race(tideCampaign,
    () => request(player, adjustmentRoute(a), 'POST', adjustment, resourceKey),
    () => request(player, adjustmentRoute(b), 'POST', adjustment));
  assert.deepEqual(placementsRace.map(({ status }) => status), [200, 409]);
  const adjusted = placementsRace[0].data.sheet.character;
  assert.equal(adjusted.revision, 3);
  assert.equal(adjusted.values.charge, 7);
  assert.deepEqual(adjusted.derived, { balance: 4, margin: -2 });
  assert.deepEqual((await expectStatus(200, player, b.path)).sheet.character, adjusted);
  assert.deepEqual((await expectStatus(200, player, tideSheet)).character, adjusted);
  assert.deepEqual((await expectStatus(200, player, adjustmentRoute(a), 'POST', adjustment, resourceKey)).sheet.character, adjusted);
  await expectCharacterEvent(playerChanges, 3, tideCampaign);
  await expectCharacterEvent(managerChanges, 3, tideCampaign);
  assert.deepEqual(observerChanges, []);
  const { rows: resourceAudit } = await pool.query("select id from audit_events where action='character.resource.adjust' and target_id=$1", [editedSurvey.id]);
  assert.equal(resourceAudit.length, 1);
  const beforeAssignment = await expectStatus(200, player, a.path);
  assert.deepEqual(await expectStatus(400, owner, '/tokens/' + a.token.id + '/owner', 'POST', {
    ownerUserId: observer.id, expectedVersion: beforeAssignment.tokenVersion,
  }), { error: 'INVALID_OWNER' });
  assert.deepEqual(await expectStatus(200, player, a.path), beforeAssignment);
  await expectStatus(404, observer, a.path);
  // Preserve coverage of legacy placements with mismatched ownership. The assignment API
  // now rejects creation of that state, but existing rows must still hide the sheet.
  const { rows: [reassigned] } = await pool.query(
    'update tokens set owner_user_id=$1, version=version+1 where id=$2 and version=$3 returning version',
    [observer.id, a.token.id, beforeAssignment.tokenVersion]);
  assert.ok(reassigned);
  assert.deepEqual(await expectStatus(200, observer, a.path), { tokenVersion: reassigned.version, linked: false, sheet: null });
  assert.equal((await expectStatus(200, owner, a.path)).linked, true);
  await expectStatus(404, player, a.path);
  await expectStatus(200, owner, '/tokens/' + a.token.id + '/owner', 'POST', { ownerUserId: player.id });

  const { scene: sameCampaignCopy } = await expectStatus(201, owner, '/scenes/' + tokenScene.id + '/duplicate', 'POST');
  const { rows: sameCampaignLinks } = await pool.query('select distinct character_id from tokens where scene_id=$1', [sameCampaignCopy.id]);
  assert.deepEqual(sameCampaignLinks, [{ character_id: editedSurvey.id }]);
  const { campaign: copiedCampaign } = await expectStatus(201, owner, tidePath + '/duplicate', 'POST');
  const { rows: copiedLinks } = await pool.query('select distinct character_id from tokens t join scenes s on t.scene_id=s.id where s.campaign_id=$1', [copiedCampaign.id]);
  assert.deepEqual(copiedLinks, [{ character_id: null }]);
  const unlinked = await expectStatus(200, owner, b.path, 'PATCH', { characterId: null, expectedTokenVersion: bVersion });
  assert.equal(unlinked.sheet, null);
  await expectStatus(404, player, adjustmentRoute(b), 'POST', { ...adjustment, expectedRevision: 3 });
  assert.deepEqual((await pool.query('select resources from tokens where id=$1', [b.token.id])).rows[0].resources, b.token.resources);

  const tideRemoval = await race(tideCampaign,
    () => request(owner, tidePath + '/members/' + player.id, 'DELETE'),
    () => request(player, adjustmentRoute(a), 'POST', { ...adjustment, expectedRevision: 3 }));
  assert.deepEqual(tideRemoval.map(({ status }) => status), [204, 404]);
  await expectStatus(404, player, tideSheet, 'PATCH', tideEdit, tideKey);
  await expectStatus(404, player, adjustmentRoute(a), 'POST', adjustment, resourceKey);
  group('two sheets, one source for linked token resources, safe projections, scoped copies, revision races, audit and revocation');

  await stopApi();
  await startApi();
  assert.deepEqual((await expectStatus(200, gm, eastSheet)).character.derived, { ward: 7 });
  assert.deepEqual((await expectStatus(200, player, westSheet + '/sheet')).character.derived, { ward: 9 });
  assert.deepEqual((await expectStatus(200, owner, tideSheet + '/sheet')).character.derived, { balance: 4, margin: -2 });
  assert.equal((await expectStatus(200, owner, a.path)).sheet.character.values.charge, 7);
  await pool.query('delete from campaigns where id=$1', [east]);
  for (const table of ['campaign_rules_locks', 'character_admissions', 'characters', 'rest_operation_receipts']) {
    const { rows: [{ n }] } = await pool.query('select count(*)::int as n from ' + table + ' where campaign_id=$1', [east]);
    assert.equal(n, 0, table);
  }
  await expectStatus(200, player, templates + '/' + template.id);
  await expectStatus(200, player, westSheet);
  group('copy excludes Character Studio, archive and restore, API restart and physical cascade preserve personal and unrelated data');

  const free = await campaign('Lock profile');
  const freePath = '/campaigns/' + free;
  await accept(await invite(owner, free), player);
  assert.equal((await set(owner, freePath, ember)).status, 201);
  const rulesRace = await race(free,
    () => submit(player, freePath, { ...admissionRequest, expectedTemplateRevision: 2 }),
    () => set(owner, freePath, tide, 1));
  assert.deepEqual(rulesRace.map(({ status }) => status), [201, 409]);
  assert.equal(rulesRace[1].data.error, 'RULESET_LOCKED');
  const switchFirst = await campaign('Switch rules first');
  const switchPath = '/campaigns/' + switchFirst;
  await accept(await invite(owner, switchFirst), player);
  assert.equal((await set(owner, switchPath, ember)).status, 201);
  const switchRace = await race(switchFirst, () => set(owner, switchPath, tide, 1),
    () => submit(player, switchPath, { ...admissionRequest, expectedTemplateRevision: 2 }));
  assert.deepEqual(switchRace.map(({ status }) => status), [200, 409]);
  assert.equal(switchRace[1].data.error, 'RULESET_MISMATCH');
  const contenderCount = 12;
  const profile = async (campaignIds) => {
    const start = performance.now();
    const results = await Promise.all(campaignIds.map(async (campaignId) => {
      const sent = performance.now();
      const r = await request(owner, '/campaigns/' + campaignId + '/characters', 'POST', { name: 'Profile NPC', ...emberGuildExample });
      assert.equal(r.status, 201);
      return performance.now() - sent;
    }));
    results.sort((a, b) => a - b);
    return { total: Math.round(performance.now() - start), p50: Math.round(results[Math.ceil(results.length * 0.5) - 1]),
      p95: Math.round(results[Math.ceil(results.length * 0.95) - 1]) };
  };
  const separate = await Promise.all(Array.from({ length: contenderCount }, (_, index) => campaign('Profile ' + index)));
  for (const id of separate) assert.equal((await set(owner, '/campaigns/' + id, ember)).status, 201);
  console.log('PROFILE HTTP ms (' + contenderCount + ' parallel, same campaign):', await profile(Array(contenderCount).fill(free)));
  console.log('PROFILE HTTP ms (' + contenderCount + ' parallel, separate campaigns):', await profile(separate));
  group('rules lock serializes against admission; same/different campaign contention measured');
} finally {
  for (const socket of wires) socket.disconnect();
  await stopApi();
  await pool.end();
  await rm(lab, { recursive: true, force: true });
}
