// Opt-in synthetic campaign only. Re-run safely after a partial setup.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const home = '.data/spatial-lab/',
  origin = 'http://127.0.0.1:35513';
const { creds, campaignId, sceneId } = JSON.parse(readFileSync(home + 'demo.json', 'utf8'));
const state = home + 'village-' + campaignId + '.json';
const title = 'Ольховый брод · 3D · Деревня';
assert.ok(creds.every((u) => u.email.endsWith('@example.test')));
const { createServer } = createRequire(new URL('../apps/web/package.json', import.meta.url))('vite');
const vite = await createServer({
  configFile: false,
  root: 'prototypes/alder-ford',
  server: { middlewareMode: true, hmr: false },
  cacheDir: 'dist/.plan',
});
let lines, monsters;
try {
  lines = (await vite.ssrLoadModule('/ford-plan.ts')).fordPlan();
  const { collection, describe } = await vite.ssrLoadModule('/powers.ts');
  const { preset } = await vite.ssrLoadModule('/tactics.ts');
  monsters = collection((form) => preset(form, { x: 0, z: 0 })).map((m) => ({
    ...m,
    gmNote: [
      m.profile.notes,
      'КД ' +
        m.ac +
        ' · Скорость ' +
        m.speed +
        ' фт · Атака +' +
        m.hit +
        ' · Урон 1d' +
        m.damage +
        '+' +
        m.mod,
      ...m.profile.powers.map((p) => p.name + ' · ' + describe(p) + ' · применений ' + p.uses),
    ].join('\n'),
  }));
} finally {
  await vite.close();
}
let cookie;
async function request(path, data, method = data ? 'POST' : 'GET') {
  const r = await fetch(origin + '/api' + path, {
    method,
    headers: {
      origin,
      ...(cookie ? { cookie } : {}),
      ...(data ? { 'content-type': 'application/json', 'Idempotency-Key': randomUUID() } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
  });
  if (!r.ok) throw Error(method + ' ' + path + ' ' + r.status + ' ' + (await r.json()).error);
  if (!cookie)
    cookie = r.headers
      .getSetCookie()
      .find((s) => s.startsWith('nri_session='))
      .split(';')[0];
  return r.status === 204 ? null : r.json();
}
const { email, password } = creds[0];
await request('/auth/login', { email, password });
const scenes = () => request('/campaigns/' + campaignId + '/scenes');
const all = await scenes();
assert.ok(all.some((s) => s.id === sceneId && s.title === 'Ольховый брод · 3D'));
if (existsSync(state) && JSON.parse(readFileSync(state, 'utf8')).complete) {
  console.log('Village already prepared. Select it from the GM scene list.');
  process.exit(0);
}
let scene = existsSync(state) ? all.find((s) => s.id === JSON.parse(readFileSync(state, 'utf8')).id) : null;
if (!scene) {
  assert.ok(!all.some((s) => s.title === title));
  scene = (await request('/scenes', { campaignId, title, gridSize: 32, draft: true })).scene;
  writeFileSync(state, JSON.stringify({ id: scene.id }), { flag: 'wx' });
}
assert.equal(scene.title, title);
const sp = '/scenes/' + scene.id;
if (scene.width !== 1920 || scene.height !== 1920)
  await request(
    sp,
    { expectedVersion: scene.version, width: 1920, height: 1920, unitLabel: 'ft', unitsPerCell: 5 },
    'PATCH',
  );
const geometry = () => request(sp + '/geometry');
await request(
  sp + '/geometry/visibility-policy',
  { expectedRevision: (await geometry()).revision, enabled: false, backgroundMapPublic: true },
  'PATCH',
);
await request(
  sp + '/geometry/movement-policy',
  { expectedRevision: (await geometry()).revision, enabled: true },
  'PATCH',
);
const existing = (await geometry()).obstacles;
const eq = (a, b) =>
  a.kind === b.kind &&
  a.start.x === b.start.x &&
  a.start.y === b.start.y &&
  a.end.x === b.end.x &&
  a.end.y === b.end.y;
for (const line of lines)
  if (!existing.some((a) => eq(a, line)))
    await request(sp + '/geometry', {
      ...line,
      visibility: 'STANDARD',
      blocksVision: line.kind !== 'WINDOW',
      blocksMovement: true,
      doorState: line.kind === 'DOOR' ? 'CLOSED' : null,
    });
const built = await geometry();
assert.equal(built.obstacles.length, lines.length);
console.log('Verified', lines.length, 'published segments');
const tokens = () => request(sp + '/tokens');
const original = await request('/scenes/' + sceneId + '/tokens');
const setLook = async (v, name) => {
  if (v.marker !== 'ford:' + name)
    await request('/tokens/' + v.id, { expectedVersion: v.version, marker: 'ford:' + name }, 'PATCH');
};
for (const [look, x, y] of [
  ['bell', 31, 33],
  ['thorn', 37, 35],
  ['ash', 41, 37],
  ['reed', 43, 33],
  ['witch', 29, 37],
  ['dew', 23, 35],
]) {
  const { name, gmNote, max: hp, profile } = monsters.find((m) => m.look === look);
  const primary = profile.powers[0];
  const v =
    (await tokens()).find((t) => t.name === name) ??
    (
      await request('/tokens', {
        sceneId: scene.id,
        name,
        gmNote,
        x,
        y,
        resources: [
          { label: 'HP', current: hp, maximum: hp, visible: true },
          { label: primary.name.slice(0, 24), current: primary.uses, maximum: primary.uses, visible: false },
        ],
      })
    ).token;
  await setLook(v, look);
}
if (!(await tokens()).some((t) => t.hidden))
  await request('/tokens', { sceneId: scene.id, name: 'Скрытый наблюдатель', hidden: true, x: 19, y: 33 });
let current = (await scenes()).find((s) => s.id === scene.id);
if (!current.isActive) await request(sp + '/activate', { expectedVersion: current.version }, 'PUT');
assert.equal((await request(sp + '/spatial')).segments.length, lines.length);
for (const [i, look, x, y] of [
  [1, 'mira', 21, 31],
  [2, 'yan', 25, 35],
]) {
  const source = original.find((t) => t.name === creds[i].displayName && t.ownerUserId);
  if (source)
    await request('/tokens/' + source.id + '/transfer', {
      sourceSceneId: sceneId,
      destinationSceneId: scene.id,
      expectedVersion: source.version,
      x,
      y,
    });
  const hero = (await tokens()).find((t) => t.name === creds[i].displayName && t.ownerUserId);
  assert.ok(hero && (!source || hero.id === source.id));
  await setLook(hero, look);
}
assert.equal((await tokens()).length, 9);
writeFileSync(state, JSON.stringify({ id: scene.id, complete: true }));
console.log('Published public demo with two linked heroes and six bestiary NPCs');
