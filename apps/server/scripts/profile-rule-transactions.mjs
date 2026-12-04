import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rmdir } from 'node:fs/promises';
import { cpus, platform, release, tmpdir, totalmem } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createRulesetExample, defaultRuleValues } from '@nri/contracts/rules';

// Only explicitly named local, disposable databases can be migrated by this profile.
const connection = new URL(process.env.DATABASE_URL);
assert.equal(process.env.NODE_ENV, 'test');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(connection.hostname));
assert.match(connection.pathname, /^\/nri_rules_profile_[a-z0-9]+$/);
process.env.LOG_LEVEL = 'silent';
process.env.HOST = '127.0.0.1';
const uploads = await mkdtemp(join(tmpdir(), 'everdoor-rule-profile-'));
process.env.UPLOAD_DIR = uploads;
const { db, pool } = await import('../dist/db/index.js');
const { createApp } = await import('../dist/app.js');
const migrationDir = fileURLToPath(new URL('../drizzle/', import.meta.url));
const initialEmbers = 200;
const concurrency = 4;
const batches = 16;
const accounts = [];
let app;
let base;

async function request(path, { cookie, body, key = randomUUID() } = {}) {
  const headers = { origin: process.env.WEB_ORIGIN, 'idempotency-key': key };
  if (cookie) headers.cookie = cookie;
  if (body) headers['content-type'] = 'application/json';
  const payload = body ? JSON.stringify(body) : undefined;
  const started = performance.now();
  const response = await fetch(base + path, { method: body ? 'POST' : 'GET', headers, body: payload });
  const data = await response.json();
  return { status: response.status, data, headers: response.headers, ms: performance.now() - started };
}

function expectStatus(response, expected) {
  assert.equal(response.status, expected, JSON.stringify(response.data));
  return response.data;
}

async function createAccount(index) {
  const suffix = randomUUID().replaceAll('-', '');
  const registered = await request('/auth/register', {
    body: { email: 'profile' + suffix + '@example.invalid', password: randomUUID(), displayName: 'Profile ' + index },
  });
  expectStatus(registered, 201);
  const cookie = registered.headers.getSetCookie().find(value => value.startsWith('nri_session='))?.split(';')[0];
  assert.ok(cookie);
  const definition = createRulesetExample('profile.p' + suffix, 'Profile rules', 'lantern');
  const form = definition.forms[0];
  const resource = form.fields.find(field => field.id === 'embers');
  resource.max = initialEmbers;
  resource.default = initialEmbers;
  const action = definition.actions.find(item => item.id === 'ward-light');
  action.outcomes = [{ id: 'steady', label: 'Steady', effects: [{ type: 'addState', stateId: 'focused' }] }];
  const draft = expectStatus(await request('/rulesets', { cookie, body: { definition } }), 201).ruleset;
  const published = expectStatus(await request('/rulesets/' + draft.id + '/publish', {
    cookie, body: { expectedRevision: draft.revision },
  }), 201);
  const campaign = expectStatus(await request('/campaigns', {
    cookie, body: { title: 'Profile table', rulesPin: published.pin },
  }), 201).campaign;
  return { cookie, campaignId: campaign.id, form, characters: [] };
}

async function createCharacter(account) {
  const path = '/campaigns/' + account.campaignId + '/characters';
  const character = expectStatus(await request(path, {
    cookie: account.cookie, body: { name: 'Profile NPC', formId: account.form.id, values: defaultRuleValues(account.form) },
  }), 201).character;
  const actor = { cookie: account.cookie, path: path + '/' + character.id, id: character.id, initialRevision: character.revision, commits: 0 };
  account.characters.push(actor);
  return actor;
}

async function execute(actor, key = randomUUID()) {
  return request(actor.path + '/rule-actions', {
    cookie: actor.cookie, key, body: { actionId: 'ward-light', expectedRevision: actor.initialRevision + actor.commits, mode: 'apply' },
  });
}

function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const quantile = p => Number(sorted[Math.ceil(sorted.length * p) - 1].toFixed(2));
  return { n: sorted.length, p50Ms: quantile(0.5), p95Ms: quantile(0.95) };
}

async function measure(name, actors, iterations, contended = false) {
  const applied = [], conflicts = [], rounds = [];
  for (let i = 0; i < iterations; i++) {
    const started = performance.now();
    const results = await Promise.all(actors.map(actor => execute(actor)));
    rounds.push(performance.now() - started);
    for (const [index, response] of results.entries()) {
      if (response.status === 409 && contended) {
        assert.equal(response.data.error, 'REVISION_CONFLICT', JSON.stringify(response.data));
        conflicts.push(response.ms);
      } else {
        assert.equal(expectStatus(response, 201).run.status, 'applied');
        actors[index].commits++;
        applied.push(response.ms);
      }
    }
    assert.equal(results.filter(r => r.status === 201).length, contended ? 1 : actors.length);
  }
  return { name, attempts: actors.length * iterations, applied: stats(applied), conflicts: conflicts.length ? stats(conflicts) : null, rounds: stats(rounds) };
}

try {
  await migrate(db, { migrationsFolder: migrationDir });
  const { rows: [{ empty }] } = await pool.query('select not exists(select 1 from users) as empty');
  assert.ok(empty, 'The fixture database must be fresh');
  app = await createApp();
  base = (await app.listen({ host: '127.0.0.1', port: 0 })) + '/api';
  // Sequential setup also keeps authentication resource use outside the measured workload.
  for (let i = 0; i < concurrency; i++) accounts.push(await createAccount(i));
  const independent = [];
  for (const account of accounts) independent.push(await createCharacter(account));
  const sharedCampaign = [independent[0]];
  while (sharedCampaign.length < concurrency) sharedCampaign.push(await createCharacter(accounts[0]));
  const contended = Array(concurrency).fill(independent[0]);
  // Warm every distinct command shape, database connection and test character.
  await measure('warm independent', independent, 2);
  await measure('warm shared campaign', sharedCampaign, 2);
  await measure('warm contested actor', contended, 2, true);
  const workloads = [
    await measure('single character sequential', [independent[0]], 32),
    await measure('same character, same revision', contended, batches, true),
    await measure('different characters, one GM and campaign', sharedCampaign, batches),
    await measure('independent users, characters and campaigns', independent, batches),
  ];
  let totalCommits = 0;
  for (const actor of accounts.flatMap(account => account.characters)) {
    const sheet = expectStatus(await request(actor.path, { cookie: actor.cookie }), 200).character;
    assert.equal(sheet.revision, actor.initialRevision + actor.commits);
    assert.equal(sheet.values.embers, initialEmbers - actor.commits);
    const stored = await pool.query("select count(*)::int as applied from rule_runs where character_id=$1 and status='applied'", [actor.id]);
    assert.equal(stored.rows[0].applied, actor.commits);
    totalCommits += actor.commits;
  }
  const { rows: [{ version }] } = await pool.query("select current_setting('server_version') as version");
  console.log(JSON.stringify({ dateUtc: new Date().toISOString(), node: process.version, os: platform() + ' ' + release(),
    cpu: cpus()[0].model, logicalCpus: cpus().length, ramGiB: +(totalmem() / 2**30).toFixed(1), postgres: version,
    concurrency, verifiedCharacters: accounts.flatMap(a => a.characters).length, totalCommitsIncludingWarmup: totalCommits, workloads }, null, 2));
} finally {
  try {
    if (app) await app.close();
    else await pool.end();
  } finally {
    // This workload does not upload files. Remove only this run's empty directory.
    await rmdir(uploads);
  }
}
