import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import pg from 'pg';
import { newMap } from '@nri/contracts/map-studio';

const database = new URL(process.env.DATABASE_URL);
const api = new URL(process.env.NRI_API_URL);
assert.equal(process.env.NODE_ENV, 'test');
assert.ok(['/r6_media_final', '/nri_map_examples_test', '/r6_media_restored', '/r62_building_test'].includes(database.pathname));
for (const url of [database, api]) assert.equal(url.hostname, '127.0.0.1');
const pool = new pg.Pool({ connectionString: database.href });
const media = '/api/map-studio/media';
const projects = '/api/map-studio/projects';
let checks = 0;

async function request(actor, path, status, method = 'GET', data) {
  const response = await fetch(new URL(path, api), {
    method, signal: AbortSignal.timeout(15_000),
    headers: { ...(actor && { cookie: actor.cookie }), ...(data && { 'Content-Type': 'application/json' }) },
    ...(data && { body: JSON.stringify(data) }),
  });
  assert.equal(response.status, status, method + ' ' + path);
  return response;
}
async function json(actor, path, status, method, data) {
  return (await request(actor, path, status, method, data)).json();
}
async function register() {
  const credentials = { displayName: 'Media archive test', email: randomUUID() + '@example.test', password: randomUUID() };
  const response = await request(undefined, '/api/auth/register', 201, 'POST', credentials);
  return { cookie: response.headers.getSetCookie().find(value => value.startsWith('nri_session=')).split(';')[0], id: (await response.json()).user.id };
}
async function check(name, run) {
  await run();
  console.log(`PASS ${++checks} ${name}`);
}
const pathOf = ({ assetId, version }) => media + '/' + assetId + '/versions/' + version;
const projectPath = id => projects + '/' + id;
async function stored(id, revision) {
  return (await pool.query('select document from map_revisions where project_id=$1 and revision=$2', [id, revision])).rows[0].document;
}

try {
  const owner = await register();
  const outsider = await register();
  const firstPage = await json(owner, media, 200);
  const items = [...firstPage.items];
  if (firstPage.nextOffset !== null) items.push(...(await json(owner, media + '?offset=' + firstPage.nextOffset, 200)).items);
  const a = items.find(row => row.name === 'Broad oak');
  const b = items.find(row => row.name === 'Scots pine');
  const { resource: publicOak } = await json(owner, pathOf(a), 200);
  const { resource: publicPine } = await json(owner, pathOf(b), 200);
  const { media: _oak, ...oak } = publicOak;
  const { media: _pine, ...pine } = publicPine;
  const source = { ...oak, name: 'Private archive proof', id: randomUUID(), tags: ['archive-proof'], category: 'FOREST' };
  let first;
  let privateMap;
  const name = 'Synthetic archival map';
  const base = newMap(name);
  const placement = { id: randomUUID(), kind: 'PROP', asset: 'oak', at: { x: 144, y: 120 }, layer: 'NATURE',
    width: 80, depth: 80, elevation: 70, rotation: 0, order: 0, resourceId: source.id };

  await check('five authenticated sets, filtered tags and valid separate view bytes', async () => {
    assert.equal(items.length, 50);
    assert.deepEqual([...new Set(items.map(item => item.category))].sort(), ['DUNGEON', 'FOREST', 'INTERIORS', 'ROADS_WATER', 'VILLAGE']);
    assert.ok(items.filter(item => item.kind === 'PROP').every(item => item.paired));
    assert.deepEqual((await json(owner, media + '?q=Кряжистый&category=FOREST&kind=PROP', 200)).items.map(item => item.assetId), [a.assetId]);
    const image = await request(owner, pathOf(a) + '/image/top', 200);
    assert.equal(image.headers.get('cache-control'), 'private, no-store');
    assert.equal(createHash('sha256').update(Buffer.from(await image.arrayBuffer())).digest('hex'), a.checksum);
    await request(undefined, pathOf(a) + '/image/thumbnail', 401);
  });
  await check('private upload is denied to another user, including direct thumbnails and forged map pins', async () => {
    ({ resource: first } = await json(owner, media, 201, 'POST', source));
    assert.deepEqual((await json(owner, media, 201, 'POST', source)).resource.media, first.media);
    await request(owner, media, 409, 'POST', { ...source, name: 'Conflicting retry' });
    const { items: other } = await json(outsider, media + '?q=archive-proof', 200);
    assert.equal(other.length, 0);
    for (const suffix of ['', '/image/top', '/image/dimetric', '/image/thumbnail']) await request(outsider, pathOf(first.media) + suffix, 404);
    await request(outsider, media + '/' + first.media.assetId + '/versions', 404);
    await request(outsider, media + '/' + first.media.assetId + '/activity', 404, 'PUT', { favorite: true });
    const map = { ...base, resources: [{ id: source.id, kind: 'PROP', media: first.media }], elements: [placement] };
    await request(outsider, projects, 404, 'POST', map);
    ({ project: privateMap } = await json(owner, projects, 201, 'POST', map));
    assert.deepEqual((await stored(privateMap.id, 1)).resources, map.resources);
    const copy = await json(owner, projectPath(privateMap.id) + '/copy', 201, 'POST');
    assert.deepEqual((await stored(copy.project.id, 1)).resources, map.resources);
    const authors = await pool.query('select count(*)::int as count from map_media_blobs where sha256=$1', [a.checksum]);
    assert.equal(authors.rows[0].count, 1);
  });
  await check('optimistic version publishing preserves maps, old image digests and complete history', async () => {
    const endpoint = media + '/' + first.media.assetId + '/versions';
    const candidate = { expectedVersion: 1, resource: { ...pine, id: randomUUID(), name: 'Private archive proof v2', category: 'FOREST' } };
    const battle = await Promise.all([201, 409].map(async (_unused) => {
      const result = await fetch(new URL(endpoint, api), { method: 'POST', headers: { cookie: owner.cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify(candidate) });
      return result.status;
    }));
    assert.deepEqual(battle.sort(), [201, 409]);
    await request(outsider, endpoint, 404, 'POST', candidate);
    const history = await json(owner, endpoint, 200);
    assert.deepEqual(history.versions.map(row => row.version), [2, 1]);
    const before = await json(owner, projectPath(privateMap.id), 200);
    assert.equal(before.project.document.resources[0].top, oak.top);
    const old = await json(owner, pathOf(first.media), 200);
    assert.equal(old.resource.top, oak.top);
    const next = await json(owner, pathOf({ ...first.media, version: 2 }), 200);
    assert.equal(next.resource.top, pine.top);
    const draft = { ...before.project.document, resources: [{ id: source.id, kind: 'PROP', media: next.resource.media }] };
    const edited = await json(owner, projectPath(privateMap.id), 200, 'PUT', { revision: 1, document: draft });
    assert.equal(edited.project.document.resources[0].top, pine.top);
    const after = await json(owner, projectPath(privateMap.id) + '/revisions/1', 200);
    assert.equal(after.document.resources[0].top, oak.top);
  });
  await check('legacy inline revision remains readable while an explicit save pins its images', async () => {
    const id = randomUUID();
    const legacy = { ...base, resources: [source], elements: [placement] };
    await pool.query('insert into map_projects(id,owner_id,title) values($1,$2,$3)', [id, owner.id, name]);
    await pool.query('insert into map_revisions(project_id,revision,document) values($1,1,$2)', [id, legacy]);
    assert.equal((await json(owner, projectPath(id), 200)).project.document.resources[0].top, oak.top);
    const updated = await json(owner, projectPath(id), 200, 'PUT', { revision: 1, document: legacy });
    assert.equal(updated.project.revision, 2);
    assert.equal(updated.project.document.resources[0].top, oak.top);
    const pinned = await stored(id, 2);
    assert.ok(pinned.resources[0].media);
    assert.equal(pinned.resources[0].top, undefined);
    assert.deepEqual(pinned.elements, legacy.elements);
    assert.deepEqual(await stored(id, 1), legacy);
    await request(owner, projectPath(id), 409, 'PUT', { revision: 1, document: legacy });
    assert.equal((await json(owner, projectPath(id), 200)).project.revision, 2);
    const campaign = await json(owner, '/api/campaigns', 201, 'POST', { title: 'Archived media table' });
    const release = await json(owner, projectPath(id) + '/publish', 201, 'POST', {
      revision: 2, campaignId: campaign.campaign.id, requestId: randomUUID(), projection: 'DIMETRIC',
    });
    const objects = await json(owner, '/api/scenes/' + release.sceneId + '/objects', 200);
    assert.ok(objects.some(object => object.mapAppearance?.image === oak.dimetric));
    await request(outsider, '/api/scenes/' + release.sceneId + '/objects', 404);
  });
  await check('favorites and latest use are scoped to the requesting user', async () => {
    await request(owner, media + '/' + a.assetId + '/activity', 200, 'PUT', { favorite: true, used: true });
    const favorite = await json(owner, media + '?filter=favorite', 200);
    const recent = await json(owner, media + '?filter=recent', 200);
    assert.deepEqual(favorite.items.map(item => item.assetId), [a.assetId]);
    assert.deepEqual(recent.items.map(item => item.assetId), [a.assetId]);
    assert.equal((await json(outsider, media + '?filter=favorite', 200)).items.length, 0);
    await request(owner, media + '/' + a.assetId + '/activity', 200, 'PUT', { favorite: false });
    assert.equal((await json(owner, media + '?filter=favorite', 200)).items.length, 0);
  });
} finally { await pool.end(); }
