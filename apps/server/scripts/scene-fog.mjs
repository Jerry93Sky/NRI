import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import sharp from 'sharp';
import { io } from 'socket.io-client';
import { pool as appPool } from '../dist/db/index.js';
import { readFogRaster } from '../dist/modules/fog/service.js';
import { joinPlayerFogRaster } from '../dist/modules/fog/imageCache.js';
import { digest } from '../dist/security/access.js';

const api = new URL(process.env.NRI_API_URL ?? 'http://127.0.0.1:3013');
const database = new URL(process.env.DATABASE_URL);
assert.equal(process.env.NODE_ENV, 'test');
assert.equal(database.pathname, '/nri_fog_test');
for (const url of [api, database]) assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname));
const pool = new pg.Pool({ connectionString: database.href, query_timeout: 8000 });
const marker = randomUUID().slice(0, 8);
const password = randomUUID();
const wallColor = [22, 24, 26];
const leftColor = [220, 32, 52];
const rightColor = [18, 194, 109];
const dimLeft = [101, 27, 36];
let socket;
let passed = 0;

async function check(label, run) {
  await run();
  console.log(`PASS ${++passed} ${label}`);
}

async function request(actor, path, method = 'GET', data, status = 200, headers = {}) {
  const form = data instanceof FormData;
  const response = await fetch(new URL(path, api), {
    method, signal: AbortSignal.timeout(10000), headers: { ...(actor ? { cookie: actor.cookie } : {}),
      ...(data && !form ? { 'content-type': 'application/json' } : {}), ...headers },
    ...(data ? { body: form ? data : JSON.stringify(data) } : {}),
  });
  assert.equal(response.status, status, method + ' ' + path + ' (' + response.status + ')');
  return response;
}

async function json(actor, path, method, data, status, headers) {
  return (await request(actor, path, method, data, status, headers)).json();
}

async function authenticate(email, displayName) {
  const response = displayName
    ? await request(null, '/api/auth/register', 'POST', { email, displayName, password }, 201)
    : await request(null, '/api/auth/login', 'POST', { email, password });
  const cookie = response.headers.getSetCookie().find((part) => part.startsWith('nri_session='))?.split(';')[0];
  assert.ok(cookie);
  return { id: (await response.json()).user.id, cookie, email };
}

async function makeMap(owner, campaignId, name) {
  const side = 256;
  const pixels = Buffer.alloc(side * side * 3);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) pixels.set(x < side / 2 ? leftColor : rightColor, (y * side + x) * 3);
  }
  const bytes = await sharp(pixels, { raw: { width: side, height: side, channels: 3 } }).png().toBuffer();
  const multipart = new FormData();
  multipart.append('files', new Blob([bytes], { type: 'image/png' }), name + '.png');
  const body = await json(owner, `/api/campaigns/${campaignId}/assets?category=MAP`, 'POST', multipart, 201);
  return body.asset;
}

async function pixels(actor, path, headers) {
  const response = await request(actor, path, 'GET', undefined, 200, headers);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(response.headers.get('content-type'), 'image/webp');
  assert.equal(response.headers.get('accept-ranges'), 'none');
  assert.equal(response.headers.get('etag'), null);
  const { data, info } = await sharp(Buffer.from(await response.arrayBuffer())).raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.channels, 3);
  return (x, y) => [...data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3)];
}

try {
  const owner = await authenticate(`owner-${marker}@example.test`, 'Fog Owner');
  const a = await authenticate(`a-${marker}@example.test`, 'Fog Player A');
  const b = await authenticate(`b-${marker}@example.test`, 'Fog Player B');
  const stranger = await authenticate(`stranger-${marker}@example.test`, 'Fog Stranger');
  const { campaign } = await json(owner, '/api/campaigns', 'POST', { title: `Fog ${marker}`, description: '' }, 201);
  const campaigns = `/api/campaigns/${campaign.id}`;
  const { invitation } = await json(owner, '/api/invitations', 'POST', { campaignId: campaign.id }, 201);
  for (const actor of [a, b]) await request(actor, `/api/invitations/${invitation}/accept`, 'POST');
  const { scene: original } = await json(owner, '/api/scenes', 'POST', { campaignId: campaign.id, title: 'Fog room', gridSize: 32 }, 201);
  const scenePath = `/api/scenes/${original.id}`;
  const snapshotPath = scenePath + '/player-snapshot';
  const mapPath = scenePath + '/background';
  const fogPath = scenePath + '/fog';
  const geometry = scenePath + '/geometry';
  const { scene: resized } = await json(owner, scenePath, 'PATCH', { width: 256, height: 256, expectedVersion: original.version });
  const map = await makeMap(owner, campaign.id, 'private-quadrants');
  let { scene } = await json(owner, mapPath, 'PUT', { assetId: map.id, expectedVersion: resized.version });
  const getRevision = async () => (await json(owner, geometry)).revision;
  const policy = async (enabled, backgroundMapPublic, status = 200) =>
    json(owner, geometry + '/visibility-policy', 'PATCH', { enabled, backgroundMapPublic, expectedRevision: await getRevision() }, status);
  const { scene: inactive } = await json(owner, '/api/scenes', 'POST', { campaignId: campaign.id, title: 'Inactive room' }, 201);
  const addSource = async (actor, x) => {
    const { token } = await json(owner, '/api/tokens', 'POST', { sceneId: scene.id, name: actor.email, x, y: 1.5, visionRadius: 3 }, 201);
    return (await json(owner, `/api/tokens/${token.id}/owner`, 'POST', { ownerUserId: actor.id })).token;
  };
  let source = await addSource(a, 1.5);
  await addSource(b, 6.5);
  const wall = { kind: 'WALL', doorState: null, visibility: 'SECRET', blocksMovement: true, blocksVision: true,
    start: { x: 128, y: 0 }, end: { x: 128, y: 256 } };
  await json(owner, geometry, 'POST', wall, 201);
  const assetUrl = `/api/assets/${map.id}`;

  async function checkSnapshot(actor, tacticalVisibility) {
    const response = await request(actor, snapshotPath);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    const snapshot = await response.json();
    assert.equal(snapshot.tacticalVisibility, tacticalVisibility);
    const byId = rows => [...rows].sort((left, right) => left.id.localeCompare(right.id));
    for (const resource of ['tokens', 'objects', 'layers']) {
      assert.deepEqual(byId(snapshot[resource]), byId(await json(actor, scenePath + '/' + resource)));
    }
    return snapshot;
  }

  await check('pending raster coalesces only matching player inputs and recovers after failure', async () => {
    const pending = Promise.withResolvers();
    let runs = 0;
    const draw = async () => { runs++; return pending.promise; };
    const first = joinPlayerFogRaster('a', 'rev1', draw);
    const same = joinPlayerFogRaster('a', 'rev1', draw);
    const changed = joinPlayerFogRaster('a', 'rev2', draw);
    const another = joinPlayerFogRaster('b', 'rev1', draw);
    assert.equal(same.joined, true);
    assert.equal(same.image, first.image);
    assert.equal(changed.joined, false);
    assert.equal(another.joined, false);
    assert.notEqual(changed.image, first.image);
    assert.notEqual(another.image, first.image);
    const failure = Promise.allSettled([first.image, same.image, changed.image, another.image]);
    pending.reject(new Error('synthetic raster failure'));
    assert.ok((await failure).every(({ status }) => status === 'rejected'));
    assert.equal(runs, 3);
    assert.deepEqual(await joinPlayerFogRaster('a', 'rev1', async () => Buffer.from('new frame')).image, Buffer.from('new frame'));
  });

  await check('legacy open map works before LOS and the fog route is scoped', async () => {
    await request(a, assetUrl);
    assert.deepEqual(await json(null, fogPath, 'GET', undefined, 401), { error: 'UNAUTHENTICATED' });
    for (const [actor, path] of [[a, fogPath], [a, `/api/scenes/${inactive.id}/fog`], [stranger, fogPath], [owner, fogPath]]) {
      const response = await request(actor, path, 'GET', undefined, 404);
      assert.equal(response.headers.get('cache-control'), 'private, no-store');
      assert.deepEqual(await response.json(), { error: 'NOT_FOUND' });
    }
  });
  await check('ordinary player snapshot matches existing active non-LOS APIs and denies other audiences', async () => {
    const hidden = (await json(owner, '/api/tokens', 'POST', { sceneId: scene.id, name: 'Hidden fixture',
      x: 1.5, y: 1.5, hidden: true, gmNote: 'Private fixture' }, 201)).token;
    const snapshot = await checkSnapshot(a, false);
    assert.ok(snapshot.tokens.some(({ id }) => id === source.id));
    assert.ok(!snapshot.tokens.some(({ id }) => id === hidden.id));
    assert.ok(!snapshot.layers.some(({ kind, visibleToPlayers }) => kind === 'GM' || !visibleToPlayers));
    for (const actor of [stranger, owner]) await request(actor, snapshotPath, 'GET', undefined, 404);
    await request(null, snapshotPath, 'GET', undefined, 401);
    await request(a, `/api/scenes/${inactive.id}/player-snapshot`, 'GET', undefined, 404);
  });
  await check('private background is masked in scene metadata and never served through visible object references', async () => {
    const setting = await policy(true, false);
    assert.equal(setting.tacticalVisibilityEnabled, true);
    const metadata = (await json(a, campaigns + '/scenes')).find(({ id }) => id === scene.id);
    assert.equal(metadata.fogEnabled, true);
    assert.equal(metadata.backgroundAssetId, null);
    assert.deepEqual(await policy(false, false, 409), { error: 'BACKGROUND_MAP_NOT_PUBLIC' });
    const layers = await json(owner, scenePath + '/layers');
    const objectLayer = layers.find(({ kind }) => kind === 'OBJECTS');
    await json(owner, scenePath + '/objects', 'POST', { kind: 'IMAGE', assetId: map.id, layerId: objectLayer.id,
      x: 39, y: 39, width: 16, height: 16, visible: true, locked: false }, 201);
    const objects = await json(a, scenePath + '/objects');
    assert.ok(objects.some(({ kind }) => kind === 'IMAGE'), 'Fixture image has to be within the Player LOS');
    for (const variant of ['', '?variant=thumbnail']) {
      assert.deepEqual(await json(a, assetUrl + variant, 'GET', undefined, 404), { error: 'NOT_FOUND' });
      assert.deepEqual(await json(a, `/api/assets/${map.id.toUpperCase()}${variant}`, 'GET', undefined, 404), { error: 'NOT_FOUND' });
      await request(owner, assetUrl + variant);
    }
  });
  await check('GM player view matches each real participant and leaves exploration unchanged', async () => {
    const history = () => pool.query('SELECT user_id, layout_key, explored FROM scene_exploration WHERE scene_id=$1 ORDER BY user_id', [scene.id]).then(result => result.rows);
    const before = await history();
    let projectedIds;
    for (const player of [a, b]) {
      const preview = scenePath + '/player-view/' + player.id;
      const snapshot = await json(owner, preview);
      const current = await checkSnapshot(player, true);
      if (projectedIds) assert.notDeepEqual(current.tokens.map(({ id }) => id), projectedIds);
      else projectedIds = current.tokens.map(({ id }) => id);
      assert.equal(snapshot.scene.backgroundAssetId, null);
      const byId = rows => [...rows].sort((left, right) => left.id.localeCompare(right.id));
      for (const resource of ['tokens', 'objects', 'layers']) {
        assert.deepEqual(byId(snapshot[resource]), byId(await json(player, scenePath + '/' + resource)));
      }
      await pixels(owner, preview + '/fog');
      await request(owner, preview + '/assets/' + map.id, 'GET', undefined, 404);
    }
    assert.deepEqual(await history(), before);
    await request(a, scenePath + '/player-view/' + b.id, 'GET', undefined, 404);
    await request(owner, scenePath + '/player-view/' + stranger.id, 'GET', undefined, 404);
  });
  await check('GM preview renders each target’s current projection without recording a visit', async () => {
    const preview = (sceneId, playerId) => `/api/scenes/${sceneId}/player-view/${playerId}/fog`;
    const visited = () => pool.query('SELECT 1 FROM scene_exploration WHERE scene_id=$1', [scene.id]);
    assert.equal((await visited()).rowCount, 0);
    for (const [member, expected] of [[a, [leftColor, wallColor]], [b, [wallColor, rightColor]]]) {
      const image = await pixels(owner, preview(scene.id, member.id));
      assert.deepEqual([image(48, 48), image(208, 48)], expected);
    }
    assert.equal((await visited()).rowCount, 0);
    for (const [actor, targetScene, target] of [[a, scene, b], [stranger, scene, a], [owner, inactive, a], [owner, scene, stranger], [owner, scene, owner]]) {
      await request(actor, preview(targetScene.id, target.id), 'GET', undefined, 404);
    }
    await request(null, preview(scene.id, a.id), 'GET', undefined, 401);
  });
  await check('two independent recipients receive different safe, opaque images', async () => {
    const [imageA, imageB] = await Promise.all([
      pixels(a, fogPath + '?viewerUserId=' + b.id, { range: 'bytes=0-8', 'if-none-match': '*' }),
      pixels(b, fogPath),
    ]);
    assert.deepEqual([imageA(48, 48), imageA(208, 48), imageA(48, 224)], [leftColor, wallColor, wallColor]);
    assert.deepEqual([imageB(48, 48), imageB(208, 48), imageB(208, 224)], [wallColor, rightColor, wallColor]);
  });
  if (process.env.NRI_EXPERIMENTAL_LAYERED_FOG === '1') await check('layer packets contain only delivered pixels for this player and session', async () => {
    const media = 'application/vnd.everdoor.fog-layers+json';
    const headers = { accept: media };
    const cold = async (actor, base) => {
      const response = await request(actor, fogPath, 'GET', undefined, 200,
        { ...headers, ...(base && { 'x-everdoor-fog-base': base }) });
      assert.equal(response.headers.get('content-type'), media);
      assert.equal(response.headers.get('cache-control'), 'private, no-store');
      return response.json();
    };
    const sample = async (packet, x, y) => {
      const { data, info } = await sharp(Buffer.from(packet.discovery, 'base64')).raw().toBuffer({ resolveWithObject: true });
      assert.equal(info.channels, 4);
      const offset = (y * info.width + x) * 4;
      return [...data.subarray(offset, offset + 4)];
    };
    const first = await cold(a);
    assert.equal(first.base, null);
    assert.deepEqual(await sample(first, 48, 48), [...leftColor, 255]);
    assert.deepEqual(await sample(first, 208, 48), [0, 0, 0, 0]);
    const next = await cold(a, first.receipt);
    assert.equal(next.base, first.receipt);
    assert.equal(next.discovery, '');
    assert.equal(next.known, first.known);
    const other = await cold(b, next.receipt);
    assert.equal(other.base, null);
    assert.deepEqual(await sample(other, 48, 48), [0, 0, 0, 0]);
    assert.deepEqual(await sample(other, 208, 48), [...rightColor, 255]);
    const secondSession = await authenticate(a.email);
    assert.equal((await cold(secondSession, next.receipt)).base, null);
    await request(stranger, fogPath, 'GET', undefined, 404, { ...headers, 'x-everdoor-fog-base': next.receipt });
    assert.equal((await request(owner, scenePath + '/player-view/' + a.id + '/fog',
      'GET', undefined, 200, headers)).headers.get('content-type'), 'image/webp');
  });
  await check('exploration persists for the same recipient after a move and a new authenticated session', async () => {
    socket = io(api.origin, { autoConnect: false, reconnection: false, timeout: 5000,
      transports: ['websocket'], extraHeaders: { cookie: a.cookie } });
    await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); socket.connect(); });
    assert.deepEqual(await socket.timeout(5000).emitWithAck('campaign:join', campaign.id), { ok: true, role: 'PLAYER' });
    const ack = await socket.timeout(5000).emitWithAck('token:move', { tokenId: source.id, expectedVersion: source.version, x: 6.5, y: 1.5 });
    assert.equal(ack.ok, true);
    source = ack.token;
    const secondSession = await authenticate(a.email);
    const [first, second] = await Promise.all([pixels(a, fogPath), pixels(secondSession, fogPath)]);
    for (const result of [first, second]) assert.deepEqual([result(48, 48), result(208, 48)], [dimLeft, rightColor]);
    const rows = await pool.query('SELECT user_id, octet_length(explored)::int AS bytes FROM scene_exploration WHERE scene_id=$1', [scene.id]);
    assert.equal(rows.rowCount, 2);
    assert.equal(rows.rows.find(({ user_id }) => user_id === a.id).bytes, 8);
  });
  await check('a versioned GM reset forgets historical cells, keeps current sight and replays without another write', async () => {
    const revision = await getRevision();
    const headers = { 'idempotency-key': randomUUID() };
    const reset = actor => json(actor, fogPath + '/reset', 'POST', { expectedRevision: revision }, actor === a ? 403 : 200, headers);
    assert.deepEqual(await reset(a), { error: 'FORBIDDEN' });
    assert.deepEqual(await reset(owner), { revision: revision + 1 });
    assert.deepEqual(await reset(owner), { revision: revision + 1 });
    assert.deepEqual(await json(owner, fogPath + '/reset', 'POST', { expectedRevision: revision }, 409), { error: 'CONFLICT' });
    const result = await pixels(a, fogPath);
    assert.deepEqual([result(48, 48), result(208, 48)], [wallColor, rightColor]);
    const audit = await pool.query("SELECT 1 FROM audit_events WHERE target_id=$1 AND action='fog.exploration_reset'", [scene.id]);
    assert.equal(audit.rowCount, 1);
  });
  await check('replacement clears exploration and never inherits consent to publish the previous map', async () => {
    await policy(true, true);
    await request(a, assetUrl);
    const replacement = await makeMap(owner, campaign.id, 'replacement-quadrants');
    ({ scene } = await json(owner, mapPath, 'PUT', { assetId: replacement.id, expectedVersion: scene.version }));
    const settings = await json(owner, geometry);
    assert.equal(settings.tacticalVisibilityEnabled, true);
    assert.equal(settings.backgroundMapPublic, false);
    assert.equal((await pool.query('SELECT 1 FROM scene_exploration WHERE scene_id=$1', [scene.id])).rowCount, 0);
    for (const variant of ['', '?variant=thumbnail']) await request(a, `/api/assets/${replacement.id}${variant}`, 'GET', undefined, 404);
    await pixels(a, fogPath);
  });
  await check('a geometry revision committed during render prevents delivery and a fresh request recovers', async () => {
    const cookieToken = b.cookie.slice(b.cookie.indexOf('=') + 1);
    const result = await readFogRaster(digest(cookieToken), scene.id, async () => {
      await json(owner, geometry, 'POST', { ...wall, start: { x: 0, y: 200 }, end: { x: 255, y: 200 } }, 201);
      return Buffer.from('old geometry');
    });
    assert.deepEqual(result, { error: 'FOG_CHANGED' });
    await checkSnapshot(b, true);
    assert.deepEqual((await pixels(b, fogPath))(208, 48), rightColor);
  });
  await check('ending one session during render denies only that session', async () => {
    const secondSession = await authenticate(b.email);
    const cookieToken = secondSession.cookie.slice(secondSession.cookie.indexOf('=') + 1);
    const stale = await readFogRaster(digest(cookieToken), scene.id, async () => {
      await request(secondSession, '/api/auth/logout', 'POST', undefined, 204);
      return Buffer.from('ended session');
    });
    assert.deepEqual(stale, { error: 'UNAUTHENTICATED' });
    await request(secondSession, snapshotPath, 'GET', undefined, 401);
    await checkSnapshot(b, true);
    assert.deepEqual((await pixels(b, fogPath))(208, 48), rightColor);
  });
  await check('revocation removes persisted exploration and denies direct or previously authorized requests', async () => {
    const cookieToken = a.cookie.slice(a.cookie.indexOf('=') + 1);
    const revokedDuringRender = await readFogRaster(digest(cookieToken), scene.id, async () => {
      const ownerSession = owner.cookie.slice(owner.cookie.indexOf('=') + 1);
      const preview = await readFogRaster(digest(ownerSession), scene.id, async () => {
        await request(owner, `${campaigns}/members/${a.id}`, 'DELETE', undefined, 204);
        return Buffer.from('expired preview');
      }, { previewPlayerId: a.id });
      assert.deepEqual(preview, { error: 'NOT_FOUND' });
      return Buffer.from('expired fog output');
    });
    assert.deepEqual(revokedDuringRender, { error: 'NOT_FOUND' });
    const forbidden = await request(a, fogPath, 'GET', undefined, 404);
    assert.equal(forbidden.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(await forbidden.json(), { error: 'NOT_FOUND' });
    await request(a, snapshotPath, 'GET', undefined, 404);
    await request(owner, scenePath + '/player-view/' + a.id + '/fog', 'GET', undefined, 404);
    const stored = await pool.query('SELECT 1 FROM scene_exploration WHERE scene_id=$1 AND user_id=$2', [scene.id, a.id]);
    assert.equal(stored.rowCount, 0);
    assert.deepEqual((await pixels(b, fogPath))(208, 48), rightColor);
  });
  await check('a mapless active scene receives an obscured raster without exposing another scene', async () => {
    const emptyGeometry = `/api/scenes/${inactive.id}/geometry`;
    const settings = await json(owner, emptyGeometry);
    await json(owner, emptyGeometry + '/visibility-policy', 'PATCH',
      { enabled: true, backgroundMapPublic: false, expectedRevision: settings.revision });
    const cookieToken = b.cookie.slice(b.cookie.indexOf('=') + 1);
    const stale = await readFogRaster(digest(cookieToken), scene.id, async () => {
      await json(owner, `/api/scenes/${inactive.id}/activate`, 'PUT', { expectedVersion: inactive.version });
      return Buffer.from('inactive scene');
    });
    assert.deepEqual(stale, { error: 'NOT_FOUND' });
    await request(b, snapshotPath, 'GET', undefined, 404);
    assert.deepEqual((await json(b, `/api/scenes/${inactive.id}/player-snapshot`)).tokens, []);
    await request(b, fogPath, 'GET', undefined, 404);
    const empty = await pixels(b, `/api/scenes/${inactive.id}/fog`);
    assert.deepEqual(empty(20, 20), wallColor);
  });
} finally {
  socket?.disconnect();
  await Promise.all([pool.end(), appPool.end()]);
}
