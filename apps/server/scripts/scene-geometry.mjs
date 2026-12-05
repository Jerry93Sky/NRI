import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { io } from 'socket.io-client';

const base = new URL(process.env.NRI_API_URL ?? 'http://127.0.0.1:3000');
const database = new URL(process.env.DATABASE_URL);
assert.equal(process.env.NODE_ENV, 'test');
for (const url of [base, database]) assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname));
assert.match(database.pathname, /^\/nri_(?:test|geometry_test)$/);
const db = new pg.Pool({ connectionString: database.href, query_timeout: 7000 });
const sockets = [];
const marker = randomUUID();
const password = randomUUID();
const wall = { kind: 'WALL', doorState: null, visibility: 'STANDARD', blocksMovement: true, blocksVision: true,
  start: { x: 130.12345, y: 120 }, end: { x: 550, y: 120 } };
const secret = { ...wall, kind: 'DOOR', visibility: 'SECRET', doorState: 'LOCKED' };
let passed = 0;

async function scenario(name, run) {
  await run();
  console.log(`PASS ${++passed} ${name}`);
}

async function request(actor, path, method = 'GET', data, allowed = 200, key) {
  const response = await fetch(new URL(path, base), { method, signal: AbortSignal.timeout(9000),
    headers: { ...(actor ? { cookie: actor.cookie } : {}), ...(data ? { 'content-type': 'application/json' } : {}),
      ...(key ? { 'idempotency-key': key } : {}) },
    ...(data ? { body: JSON.stringify(data) } : {}),
  });
  assert.ok([allowed].flat().includes(response.status), `${method} ${path} returned ${response.status}`);
  return { status: response.status, result: response.status === 204 ? null : await response.json(),
    cookie: response.headers.getSetCookie().find((value) => value.startsWith('nri_session='))?.split(';')[0],
    cacheControl: response.headers.get('cache-control') };
}

async function register(name) {
  const { result, cookie } = await request(null, '/api/auth/register', 'POST',
    { email: `${randomUUID()}@example.test`, displayName: name, password }, 201);
  assert.ok(cookie);
  return { id: result.user.id, cookie };
}

async function connect(actor, campaignId, role) {
  const socket = io(base.origin, { autoConnect: false, timeout: 5000, reconnection: false, transports: ['websocket'],
    extraHeaders: { cookie: actor.cookie } });
  const packets = [];
  const visibilityPackets = [];
  const tokenPackets = [];
  sockets.push(socket);
  socket.on('geometry:changed', (packet) => packets.push(packet));
  socket.on('scene:visibility:invalidated', (packet) => visibilityPackets.push(packet));
  for (const event of ['token:moved', 'token:updated', 'token:created', 'token:hidden']) socket.on(event, (packet) => tokenPackets.push({ event, packet }));
  await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); socket.connect(); });
  assert.deepEqual(await socket.timeout(5000).emitWithAck('campaign:join', campaignId), { ok: true, role });
  return { socket, packets, visibilityPackets, tokenPackets };
}

async function until(condition) {
  const deadline = Date.now() + 5000;
  while (!condition() && Date.now() < deadline) await delay(15);
  assert.ok(condition(), 'Expected committed geometry invalidation');
}

try {
  const owner = await register('Geometry Owner');
  const gm = await register('Geometry GM');
  const player = await register('Geometry Player');
  const playerB = await register('Geometry Player B');
  const stranger = await register('Geometry Stranger');
  const { result: { campaign } } = await request(owner, '/api/campaigns', 'POST', { title: `Geometry ${marker}`, description: '' }, 201);
  const { result: { campaign: otherCampaign } } = await request(stranger, '/api/campaigns', 'POST', { title: `Other ${marker}`, description: '' }, 201);
  await db.query('INSERT INTO campaign_memberships (campaign_id, user_id, role) VALUES ($1, $2, $3), ($1, $4, $5), ($1, $6, $7)',
    [campaign.id, gm.id, 'GM', player.id, 'PLAYER', playerB.id, 'PLAYER']);
  const createScene = async (actor, campaignId, title) =>
    (await request(actor, '/api/scenes', 'POST', { campaignId, title }, 201)).result.scene;
  const scene = await createScene(owner, campaign.id, 'Geometry source');
  const second = await createScene(owner, campaign.id, 'Empty scene');
  const other = await createScene(stranger, otherCampaign.id, 'Other campaign scene');
  const path = `/api/scenes/${scene.id}/geometry`;
  const view = async (actor = owner, id = scene.id) => (await request(actor, `/api/scenes/${id}/geometry`)).result;
  const ownerWire = await connect(owner, campaign.id, 'OWNER');
  const gmWire = await connect(gm, campaign.id, 'GM');
  const playerWire = await connect(player, campaign.id, 'PLAYER');
  const playerBWire = await connect(playerB, campaign.id, 'PLAYER');
  let door;
  await scenario('legacy empty snapshot and GM create use stable coordinates; Player receives no geometry invalidation', async () => {
    assert.deepEqual(await view(), { campaignId: campaign.id, sceneId: scene.id, revision: 0, obstacleMovementEnabled: false,
      tacticalVisibilityEnabled: false, backgroundMapPublic: false, obstacles: [] });
    const { result, cacheControl } = await request(gm, path, 'POST', secret, 201);
    door = result.obstacle;
    assert.equal(cacheControl, 'no-store');
    assert.deepEqual([door.start.x, door.doorState, door.visibility, door.version], [130.123, 'LOCKED', 'SECRET', 1]);
    await until(() => ownerWire.packets.length === 1 && gmWire.packets.length === 1);
    assert.deepEqual(ownerWire.packets, [{ campaignId: campaign.id, sceneId: scene.id }]);
    assert.deepEqual(playerWire.packets, []);
  });
  await scenario('membership, role and scene scope deny Player and cross-campaign requests consistently', async () => {
    const actual = `${path}/${door.id}`;
    const missing = `${path}/${randomUUID()}`;
    const edit = { ...secret, expectedVersion: 1 };
    await request(null, path, 'GET', undefined, 401);
    await request(player, path, 'GET', undefined, 403);
    await request(stranger, path, 'GET', undefined, 403);
    await request(player, path, 'POST', wall, 403);
    assert.deepEqual((await request(player, actual, 'PATCH', edit, 403)).result, (await request(player, missing, 'PATCH', edit, 403)).result);
    await request(player, actual, 'DELETE', { expectedVersion: 1 }, 403);
    await request(stranger, `/api/scenes/${other.id}/geometry/${door.id}`, 'PATCH', edit, 404);
    await request(owner, `/api/scenes/${second.id}/geometry/${door.id}`, 'PATCH', edit, 404);
    const { result } = await request(player, `/api/campaigns/${campaign.id}/scenes`);
    assert.ok(!JSON.stringify(result).includes(door.id) && !JSON.stringify(result).includes('geometryRevision'));
  });
  await scenario('validation and scene resize preserve bounds', async () => {
    await request(owner, path, 'POST', { ...wall, end: { x: scene.width + 1, y: 20 } }, 400);
    await request(owner, path, 'POST', { ...wall, end: wall.start }, 400);
    await request(owner, path, 'POST', { ...wall, doorState: 'CLOSED' }, 400);
    await request(owner, `/api/scenes/${scene.id}`, 'PATCH', { width: 400, expectedVersion: scene.version }, 409);
    assert.equal((await view()).revision, 1);
  });
  await scenario('concurrent updates permit one version and commit one audit and revision', async () => {
    const url = `${path}/${door.id}`;
    const result = await Promise.all(['OPEN', 'CLOSED'].map((doorState) =>
      request(gm, url, 'PATCH', { ...secret, doorState, expectedVersion: 1 }, [200, 409])));
    assert.deepEqual(result.map((item) => item.status).sort(), [200, 409]);
    const current = await view();
    assert.equal(current.revision, 2);
    door = current.obstacles[0];
    assert.equal(door.version, 2);
    const { rows } = await db.query('SELECT action FROM audit_events WHERE target_id = $1 ORDER BY created_at', [door.id]);
    assert.deepEqual(rows.map(({ action }) => action), ['geometry.create', 'geometry.update']);
  });
  await scenario('audit failure rolls back geometry, revision, receipt and publication', async () => {
    const original = await view();
    await until(() => ownerWire.packets.length === 2);
    await db.query(`CREATE FUNCTION nri_geometry_fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.action = 'geometry.create' THEN RAISE EXCEPTION 'geometry fixture rollback'; END IF; RETURN NEW; END $$`);
    await db.query('CREATE TRIGGER nri_geometry_fail_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION nri_geometry_fail_audit()');
    const key = randomUUID();
    try {
      await request(owner, path, 'POST', wall, 500, key);
      assert.deepEqual(await view(), original);
      assert.equal(ownerWire.packets.length, 2);
      assert.equal((await db.query('SELECT 1 FROM rest_operation_receipts WHERE request_id = $1', [key])).rowCount, 0);
    } finally {
      await db.query('DROP TRIGGER nri_geometry_fail_audit ON audit_events');
      await db.query('DROP FUNCTION nri_geometry_fail_audit()');
    }
  });
  await scenario('unknown command outcome replays with the same result and does not emit twice', async () => {
    const key = randomUUID();
    const { result: { obstacle } } = await request(owner, path, 'POST', wall, 201, key);
    assert.deepEqual((await request(owner, path, 'POST', wall, 200, key)).result.obstacle, obstacle);
    await request(owner, path, 'POST', { ...wall, blocksVision: false }, 409, key);
    await until(() => ownerWire.packets.length === 3);
    const deleteKey = randomUUID();
    await request(owner, `${path}/${obstacle.id}`, 'DELETE', { expectedVersion: 1 }, 204, deleteKey);
    await request(owner, `${path}/${obstacle.id}`, 'DELETE', { expectedVersion: 1 }, 204, deleteKey);
    await request(owner, path, 'POST', wall, 409, key);
    assert.equal((await view()).revision, 4);
    await until(() => ownerWire.packets.length === 4);
  });
  await scenario('scene and campaign copies preserve geometry with fresh IDs and idempotent replay', async () => {
    const sceneKey = randomUUID();
    const source = `/api/scenes/${scene.id}/duplicate`;
    const { result: { scene: copied } } = await request(owner, source, 'POST', undefined, 201, sceneKey);
    assert.equal((await request(owner, source, 'POST', undefined, 200, sceneKey)).result.scene.id, copied.id);
    const copiedGeometry = await view(owner, copied.id);
    assert.equal(copiedGeometry.obstacles.length, 1);
    assert.notEqual(copiedGeometry.obstacles[0].id, door.id);
    assert.deepEqual({ ...copiedGeometry.obstacles[0], id: door.id, sceneId: door.sceneId, version: door.version }, door);
    const campaignKey = randomUUID();
    const copyRoute = `/api/campaigns/${campaign.id}/duplicate`;
    const { result: { campaign: cloned } } = await request(owner, copyRoute, 'POST', undefined, 201, campaignKey);
    assert.equal((await request(owner, copyRoute, 'POST', undefined, 200, campaignKey)).result.campaign.id, cloned.id);
    const { result: sceneList } = await request(owner, `/api/campaigns/${cloned.id}/scenes`);
    const clone = sceneList.find(({ title }) => title === scene.title);
    const geometry = await view(owner, clone.id);
    assert.equal(geometry.campaignId, cloned.id);
    assert.equal(geometry.obstacles.length, 1);
    assert.notEqual(geometry.obstacles[0].id, door.id);
    assert.equal(geometry.obstacles[0].doorState, door.doorState);
  });
  await scenario('active switch, archive, restore and reconnect preserve an authorized snapshot', async () => {
    await request(owner, `/api/scenes/${second.id}/activate`, 'PUT', { expectedVersion: second.version });
    const { result: sceneList } = await request(owner, `/api/campaigns/${campaign.id}/scenes`);
    const version = sceneList.find(({ id }) => id === scene.id).version;
    const { result: { scene: archived } } = await request(owner, `/api/scenes/${scene.id}/archive`, 'PUT', { expectedVersion: version });
    await request(owner, path, 'GET', undefined, 404);
    await request(owner, `/api/scenes/${scene.id}/restore`, 'PUT', { expectedVersion: archived.version });
    assert.deepEqual((await view()).obstacles, [door]);
    ownerWire.socket.disconnect();
    await connect(owner, campaign.id, 'OWNER');
    assert.deepEqual((await view()).obstacles, [door]);
  });
  await scenario('Player LOS snapshots are recipient-specific and door changes invalidate instead of sending token payloads', async () => {
    const visibilityPath = `/api/scenes/${second.id}/geometry`;
    let playerTokenCount;
    let playerBTokenCount;
    const mapId = randomUUID();
    const storageKey = randomUUID();
    const mapBytes = Buffer.from(`synthetic visibility map ${marker}`);
    const uploadDir = process.env.UPLOAD_DIR;
    assert.ok(uploadDir, 'isolated UPLOAD_DIR is required for the geometry integration scenario');
    await mkdir(uploadDir, { recursive: true });
    await writeFile(join(uploadDir, storageKey), mapBytes);
    await db.query('INSERT INTO assets (id, campaign_id, name, category, storage_key, media_type, size, checksum, uploader_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
      [mapId, campaign.id, 'Synthetic visibility map', 'MAP', storageKey, 'image/png', mapBytes.length,
        createHash('sha256').update(mapBytes).digest('hex'), owner.id]);
    await db.query('UPDATE scenes SET background_asset_id = $1 WHERE id = $2', [mapId, second.id]);
    const makeToken = async (name, x, visionRadius = 0) => (await request(owner, '/api/tokens', 'POST',
      { sceneId: second.id, name, x, y: 5, visionRadius }, 201)).result.token;
    const source = await makeToken('Owned source', 1, 10);
    const near = await makeToken('Near', 2);
    const far = await makeToken('Far', 8);
    const sourceB = await makeToken('Player B source', 25, 3);
    const nearB = await makeToken('Player B near', 27);
    await db.query('UPDATE tokens SET owner_user_id = $2 WHERE id = $1', [source.id, player.id]);
    await db.query('UPDATE tokens SET owner_user_id = $2 WHERE id = $1', [sourceB.id, playerB.id]);
    await until(() => playerWire.tokenPackets.length >= 5 && playerBWire.tokenPackets.length >= 5);
    playerTokenCount = playerWire.tokenPackets.length;
    playerBTokenCount = playerBWire.tokenPackets.length;
    const setting = await request(gm, `${visibilityPath}/visibility-policy`, 'PATCH',
      { enabled: true, backgroundMapPublic: true, expectedRevision: (await view(owner, second.id)).revision });
    assert.equal(setting.result.tacticalVisibilityEnabled, true);
    await until(() => playerWire.visibilityPackets.length === 1);
    const publicMap = await fetch(new URL(`/api/assets/${mapId}`, base), { headers: { cookie: player.cookie } });
    assert.equal(publicMap.status, 200);
    assert.deepEqual(Buffer.from(await publicMap.arrayBuffer()), mapBytes);
    await db.query('UPDATE scene_geometry SET background_map_public = false WHERE scene_id = $1', [second.id]);
    const hiddenMapScene = await request(player, `/api/campaigns/${campaign.id}/scenes`);
    assert.equal(hiddenMapScene.result.find(({ id }) => id === second.id).backgroundAssetId, null);
    const deniedMap = await fetch(new URL(`/api/assets/${mapId}`, base), { headers: { cookie: player.cookie } });
    assert.equal(deniedMap.status, 404);
    await db.query('UPDATE scene_geometry SET background_map_public = true WHERE scene_id = $1', [second.id]);
    const visibleBeforeWall = await request(player, `/api/scenes/${second.id}/tokens`);
    assert.deepEqual(new Set(visibleBeforeWall.result.map(({ id }) => id)), new Set([source.id, near.id, far.id]));
    const visibleForPlayerB = await request(playerB, `/api/scenes/${second.id}/tokens`);
    assert.deepEqual(new Set(visibleForPlayerB.result.map(({ id }) => id)), new Set([sourceB.id, nearB.id]));
    assert.ok(!visibleForPlayerB.result.some(({ id }) => [source.id, near.id, far.id].includes(id)));
    assert.ok(!JSON.stringify(visibleBeforeWall.result).includes('visionRadius'));
    assert.equal(playerWire.tokenPackets.length, playerTokenCount);
    assert.equal(playerBWire.tokenPackets.length, playerBTokenCount);

    const grid = second.gridSize;
    const closedDoor = { kind: 'DOOR', doorState: 'CLOSED', visibility: 'STANDARD', blocksMovement: true, blocksVision: true,
      start: { x: 5 * grid, y: 3 * grid }, end: { x: 5 * grid, y: 7 * grid } };
    const doorResult = await request(gm, visibilityPath, 'POST', closedDoor, 201);
    await until(() => playerWire.visibilityPackets.length === 2);
    const behindDoor = await request(player, `/api/scenes/${second.id}/tokens`);
    assert.ok(!behindDoor.result.some(({ id }) => id === far.id));
    const openedDoor = await request(gm, `${visibilityPath}/${doorResult.result.obstacle.id}`, 'PATCH',
      { ...closedDoor, doorState: 'OPEN', expectedVersion: 1 });
    assert.equal(openedDoor.result.obstacle.version, 2);
    await until(() => playerWire.visibilityPackets.length === 3);
    const throughOpenDoor = await request(player, `/api/scenes/${second.id}/tokens`);
    assert.ok(throughOpenDoor.result.some(({ id }) => id === far.id));

    const hiddenFromSource = await makeToken('Unseen during LOS', 35);
    await until(() => playerWire.visibilityPackets.length === 4);
    assert.equal(playerWire.tokenPackets.length, playerTokenCount);
    assert.equal(playerBWire.tokenPackets.length, playerBTokenCount);
    assert.ok(!JSON.stringify(throughOpenDoor.result).includes(hiddenFromSource.id));
    const disabled = await request(gm, `${visibilityPath}/visibility-policy`, 'PATCH',
      { enabled: false, backgroundMapPublic: true, expectedRevision: (await view(owner, second.id)).revision });
    assert.equal(disabled.result.tacticalVisibilityEnabled, false);
    await until(() => playerWire.visibilityPackets.length === 5);
    const legacy = await request(player, `/api/scenes/${second.id}/tokens`);
    assert.ok(legacy.result.some(({ id }) => id === hiddenFromSource.id));
    assert.equal(playerWire.tokenPackets.length, playerTokenCount);
    assert.equal(playerBWire.tokenPackets.length, playerBTokenCount);
    const legacyMap = await fetch(new URL(`/api/assets/${mapId}`, base), { headers: { cookie: player.cookie } });
    assert.equal(legacyMap.status, 200);
    assert.deepEqual(Buffer.from(await legacyMap.arrayBuffer()), mapBytes);
  });
  await scenario('obstacle history restores every patch, cut, gap and grouped move with the original identities and properties', async () => {
    const target = await createScene(owner, campaign.id, 'Geometry history');
    const route = `/api/scenes/${target.id}/geometry`;
    const load = async () => (await request(owner, `${route}?history=1`)).result;
    const shape = ({ obstacles }) => obstacles.map(({ version, ...value }) => value);
    const states = [shape(await load())];
    async function perform(suffix, method, data, status) {
      const { revision } = await load();
      const changed = await request(owner, route + suffix, method, { ...data, expectedRevision: revision }, status);
      const snapshot = await load();
      assert.equal(snapshot.revision, revision + 1);
      states.push(shape(snapshot));
      return changed.result?.obstacle;
    }
    const edit = (entity, fields) => {
      const { id, version, sceneId, campaignId, ...input } = entity;
      return perform(`/${id}`, 'PATCH', { ...input, ...fields, expectedVersion: version });
    };
    let source = await perform('', 'POST', { ...wall, visibility: 'SECRET', start: { x: 96, y: 120 }, end: { x: 768, y: 120 } }, 201);
    source = await edit(source, { end: { x: 816, y: 120 } });
    source = await edit(source, { start: { x: 96, y: 144 }, end: { x: 816, y: 144 } });
    await perform(`/${source.id}`, 'DELETE', { expectedVersion: source.version }, 204);
    source = await perform('', 'POST', { ...wall, visibility: 'SECRET', start: { x: 96, y: 144 }, end: { x: 816, y: 144 } }, 201);
    let opening = await perform(`/${source.id}/opening`, 'POST', { kind: 'DOOR', expectedVersion: source.version, from: .2, to: .3 }, 201);
    opening = await edit(opening, { doorState: 'OPEN' });
    const right = (await load()).obstacles.find(item => item.kind === 'WALL' && item.end.x === 816);
    let window = await perform(`/${right.id}/opening`, 'POST', { kind: 'WINDOW', expectedVersion: right.version, from: .45, to: .6 }, 201);
    const farRight = (await load()).obstacles.find(item => item.kind === 'WALL' && item.end.x === 816);
    await perform(`/${farRight.id}/opening`, 'POST', { kind: 'DOOR', expectedVersion: farRight.version, from: .25, to: .55 }, 201);
    opening = await edit(opening, { start: { x: opening.start.x + 8, y: 144 }, end: { x: opening.end.x + 8, y: 144 } });
    await edit(opening, { end: { x: opening.end.x + 12, y: 144 } });
    const beforeGroup = await load();
    source = beforeGroup.obstacles.find(item => item.id === source.id);
    await perform(`/${source.id}/move-group`, 'POST', { expectedVersion: source.version, offset: { x: 24, y: 72 } });
    const moved = await load();
    assert.deepEqual(shape(moved), shape(beforeGroup).map(row => ({ ...row,
      start: { x: row.start.x + 24, y: row.start.y + 72 }, end: { x: row.end.x + 24, y: row.end.y + 72 } })));
    window = moved.obstacles.find(item => item.id === window.id);
    await edit(window, { kind: 'WALL', doorState: null });
    opening = (await load()).obstacles.find(item => item.id === opening.id);
    await perform(`/${opening.id}`, 'DELETE', { expectedVersion: opening.version }, 204);

    const playerPacketCount = playerWire.packets.length;
    const versions = new Map((await load()).obstacles.map(item => [item.id, item.version]));
    async function step(direction, expected) {
      const { revision } = await load();
      const key = randomUUID();
      const input = { direction, expectedRevision: revision };
      await request(owner, `${route}/history`, 'POST', input, 204, key);
      await request(owner, `${route}/history`, 'POST', input, 204, key);
      const value = await load();
      assert.equal(value.revision, revision + 1);
      assert.deepEqual(shape(value), expected);
      for (const obstacle of value.obstacles) {
        assert.ok(obstacle.version >= (versions.get(obstacle.id) ?? 0));
        versions.set(obstacle.id, obstacle.version);
      }
    }
    for (const expected of states.slice(0, -1).reverse()) await step('undo', expected);
    assert.deepEqual((await load()).history, { canUndo: false, canRedo: true, stale: false });
    for (const expected of states.slice(1)) await step('redo', expected);
    assert.deepEqual((await load()).history, { canUndo: true, canRedo: false, stale: false });
    const { revision } = await load();
    await request(player, `${route}?history=1`, 'GET', undefined, 403);
    await request(player, `${route}/history`, 'POST', { direction: 'undo', expectedRevision: revision }, 403);
    await request(stranger, `${route}/history`, 'POST', { direction: 'undo', expectedRevision: revision }, 403);
    assert.equal(playerWire.packets.length, playerPacketCount);
  });
  await scenario('a second GM cannot be overwritten by undo and a wall junction rejects the entire move', async () => {
    const target = await createScene(owner, campaign.id, 'Concurrent obstacle history');
    const route = `/api/scenes/${target.id}/geometry`;
    const input = { ...wall, start: { x: 96, y: 144 }, end: { x: 576, y: 144 } };
    const { result: { obstacle: source } } = await request(owner, route, 'POST', input, 201);
    await request(owner, `${route}/${source.id}/opening`, 'POST', { kind: 'DOOR', expectedVersion: source.version, from: .3, to: .5 }, 201);
    await request(owner, route, 'POST', { ...wall, start: input.end, end: { x: 576, y: 240 } }, 201);
    const snapshot = await view(owner, target.id);
    const anchor = snapshot.obstacles.find(item => item.id === source.id);
    assert.deepEqual((await request(owner, `${route}/${source.id}/move-group`, 'POST', {
      expectedVersion: anchor.version, expectedRevision: snapshot.revision, offset: { x: 48, y: 48 },
    }, 409)).result, { error: 'GEOMETRY_GROUP_JUNCTION' });
    assert.deepEqual(await view(owner, target.id), snapshot);
    const latest = { expectedRevision: snapshot.revision };
    const concurrent = await Promise.all([
      request(owner, `${route}/history`, 'POST', { ...latest, direction: 'undo' }, [204, 409]),
      request(gm, route, 'POST', { ...input, ...latest, start: { x: 96, y: 400 }, end: { x: 280, y: 400 } }, [201, 409]),
    ]);
    assert.equal(concurrent.filter(item => item.status === 409).length, 1);
    if (concurrent[1].status === 409) {
      await request(gm, route, 'POST', { ...input, expectedRevision: snapshot.revision + 1, start: { x: 96, y: 400 }, end: { x: 280, y: 400 } }, 201);
    }
    const after = (await request(owner, `${route}?history=1`)).result;
    assert.deepEqual(after.history, { canUndo: false, canRedo: false, stale: true });
    await request(owner, `${route}/history`, 'POST', { direction: 'undo', expectedRevision: after.revision }, 409);
    assert.deepEqual((await request(owner, `${route}?history=1`)).result, after);
  });
  await scenario('mixed geometry and lighting history preserves source identity, disabled state and revision guards', async () => {
    const scene = await createScene(owner, campaign.id, 'Light history');
    const geometry = `/api/scenes/${scene.id}/geometry`;
    const path = `/api/scenes/${scene.id}/lighting`;
    const historyPath = geometry + '/history';
    const saved = () => request(owner, path).then(r => r.result);
    const light = { id: randomUUID(), position: { x: 200, y: 120 }, radius: 128, tint: '#dfa785', intensity: .65 };
    const turnedOff = { ...light, enabled: false };
    const duplicate = { ...light, id: randomUUID(), position: { x: 290, y: 180 }, radius: 192, tint: '#82cfff', intensity: .3 };
    const first = { ambient: 'NIGHT', lights: [light] };
    const second = { ambient: 'NIGHT', lights: [turnedOff, duplicate] };
    const key = randomUUID();
    const put = (actor, lighting, expectedRevision, status = 200, identity) =>
      request(actor, path, 'PUT', { lighting, expectedRevision }, status, identity);
    await request(player, path, 'GET', null, 403);
    await put(player, first, 0, 403);
    assert.deepEqual((await put(owner, first, 0, 200, key)).result, (await put(owner, first, 0, 200, key)).result);
    assert.equal((await saved()).revision, 1);
    await request(owner, geometry, 'POST', wall, 201);
    await put(owner, second, 2);
    const history = async (direction) => request(owner, historyPath, 'POST', {
      expectedRevision: (await saved()).revision, direction,
    }, 204);
    await history('undo');
    assert.deepEqual((await saved()).lighting, first);
    await history('undo');
    assert.equal((await request(owner, geometry)).result.obstacles.length, 0);
    await history('redo');
    await history('redo');
    assert.deepEqual((await saved()).lighting, second);
    const { revision } = await saved();
    await put(gm, { ambient: 'DAY', lights: [turnedOff] }, revision);
    await request(owner, historyPath, 'POST', { expectedRevision: revision + 1, direction: 'undo' }, 409);
    assert.deepEqual((await saved()).lighting, { ambient: 'DAY', lights: [turnedOff] });
  });

  await scenario('role demotion and membership removal stop invalidations to already-open sockets', async () => {
    const gmCount = gmWire.packets.length;
    const memberPath = `/api/campaigns/${campaign.id}/members/${gm.id}`;
    await request(owner, `${memberPath}/role`, 'POST', { role: 'PLAYER' });
    await request(gm, path, 'GET', undefined, 403);
    const currentOwner = sockets.at(-1);
    const signals = [];
    currentOwner.on('geometry:changed', (data) => signals.push(data));
    await request(owner, path, 'POST', wall, 201);
    await until(() => signals.length === 1);
    await request(owner, memberPath, 'DELETE', undefined, 204);
    await request(gm, path, 'GET', undefined, 403);
    await request(owner, path, 'POST', wall, 201);
    await until(() => signals.length === 2);
    assert.equal(gmWire.packets.length, gmCount);
    assert.equal(playerWire.packets.length, 0);
  });
  await scenario('cutting a diagonal secret wall saves the opening and both remnants once under scene permissions', async () => {
    const target = await createScene(owner, campaign.id, 'Wall opening fixture');
    const basePath = `/api/scenes/${target.id}/geometry`;
    const original = { ...wall, visibility: 'SECRET', blocksMovement: false,
      start: { x: 576, y: 400 }, end: { x: 96, y: 112 } };
    const { result: { obstacle: source } } = await request(owner, basePath, 'POST', original, 201);
    const cutPath = `${basePath}/${source.id}/opening`;
    const input = { expectedVersion: source.version, kind: 'WINDOW', from: .75, to: .25 };
    await request(player, cutPath, 'POST', input, 403);
    await request(stranger, cutPath, 'POST', input, 403);
    await request(owner, `${path}/${source.id}/opening`, 'POST', input, 404);
    const key = randomUUID();
    const cut = await request(owner, cutPath, 'POST', input, 201, key);
    assert.deepEqual(cut.result.obstacle, { id: cut.result.obstacle.id, campaignId: campaign.id, sceneId: target.id,
      kind: 'WINDOW', doorState: null, blocksMovement: true, blocksVision: false, visibility: 'SECRET',
      start: { x: 456, y: 328 }, end: { x: 216, y: 184 }, version: 1 });
    const snapshot = await view(owner, target.id);
    const remaining = snapshot.obstacles.filter(row => row.kind === 'WALL').sort((a, b) => b.start.x - a.start.x);
    assert.equal(snapshot.revision, 2);
    assert.equal(remaining.length, 2);
    assert.deepEqual(remaining[0], { ...source, end: cut.result.obstacle.start, version: 2 });
    assert.deepEqual(remaining[1], { ...source, id: remaining[1].id, start: cut.result.obstacle.end });
    assert.deepEqual((await request(owner, cutPath, 'POST', input, 200, key)).result, cut.result);
    await request(owner, cutPath, 'POST', input, 409);
    await request(owner, `${basePath}/${cut.result.obstacle.id}/opening`, 'POST', input, 400);
    assert.deepEqual(await view(owner, target.id), snapshot);
  });
} finally {
  for (const socket of sockets) socket.disconnect();
  await db.end();
}
