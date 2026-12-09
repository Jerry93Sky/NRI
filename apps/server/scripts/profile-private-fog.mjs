import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import sharp from 'sharp';
import { alphaScenes, drawAlphaMap } from '../dist/alphaAdventure.js';

const { chromium } = createRequire(new URL('../../web/package.json', import.meta.url))('@playwright/test');
const origin = new URL(process.env.NRI_API_URL);
const database = new URL(process.env.DATABASE_URL);
assert.equal(process.env.NODE_ENV, 'test');
assert.equal(database.pathname, '/nri_fog_test');
for (const url of [origin, database]) assert.equal(url.hostname, '127.0.0.1');
const output = process.argv[2];
assert.ok(output, 'Pass an output JSON path');
async function request(actor, path, method = 'GET', body, status = 200) {
  const form = body instanceof FormData;
  const response = await fetch(new URL(path, origin), { method, signal: AbortSignal.timeout(20000),
    headers: { ...(actor ? { cookie: actor.cookie } : {}), ...(body && !form ? { 'content-type': 'application/json' } : {}) },
    body: form ? body : JSON.stringify(body) });
  assert.equal(response.status, status, method + ' ' + path + ' returned ' + response.status);
  return response;
}
const json = async (...args) => (await request(...args)).json();
async function register(displayName) {
  const r = await request(null, '/api/auth/register', 'POST', { displayName, email: randomUUID() + '@example.test', password: randomUUID() }, 201);
  return { id: (await r.json()).user.id, cookie: r.headers.getSetCookie().find(s => s.startsWith('nri_session=')).split(';')[0] };
}
const gm = await register('Profile GM');
const players = [await register('Profile West'), await register('Profile East')];
const { campaign } = await json(gm, '/api/campaigns', 'POST', { title: 'Private fog profile', description: '' }, 201);
const { invitation } = await json(gm, '/api/invitations', 'POST', { campaignId: campaign.id }, 201);
for (const player of players) await request(player, '/api/invitations/' + invitation + '/accept', 'POST');
let { scene } = await json(gm, '/api/scenes', 'POST', { campaignId: campaign.id, title: 'Night profile', gridSize: 64 }, 201);
const scenePath = '/api/scenes/' + scene.id;
const dimension=Number(process.env.NRI_FOG_SIZE??scene.width);
assert.ok([2048,4096].includes(dimension));
const throttle=Number(process.env.NRI_FOG_CPU_RATE??1);
assert.ok([1,4].includes(throttle));
const dynamic = process.env.NRI_FOG_DYNAMIC === '1';
const sampleRounds = Number(process.env.NRI_FOG_ROUNDS ?? 8);
assert.ok(Number.isInteger(sampleRounds) && sampleRounds >= 8 && sampleRounds <= 24);
if(dimension!==scene.width)({scene}=await json(gm,scenePath,'PATCH',{width:dimension,height:dimension,expectedVersion:scene.version}));
const map = await sharp(Buffer.from(drawAlphaMap(alphaScenes[2]))).png().toBuffer();
const form = new FormData();
form.append('file', new Blob([map], { type: 'image/png' }), 'night.png');
const { asset } = await json(gm, '/api/campaigns/' + campaign.id + '/assets?category=MAP', 'POST', form, 201);
await json(gm, scenePath + '/background', 'PUT', { assetId: asset.id, expectedVersion: scene.version });
const getRevision = async () => (await json(gm, scenePath + '/geometry')).revision;
await json(gm, scenePath + '/geometry/visibility-policy', 'PATCH', { enabled: true, backgroundMapPublic: false, expectedRevision: await getRevision() });
await json(gm, scenePath + '/lighting', 'PUT', { lighting: alphaScenes[2].lighting, expectedRevision: await getRevision() });
await json(gm, scenePath + '/geometry', 'POST', { kind: 'WALL', visibility: 'SECRET', doorState: null, blocksMovement: true,
  blocksVision: true, start: { x: 800, y: 0 }, end: { x: 800, y: 1500 } }, 201);
const doorFields={kind:'DOOR',visibility:'STANDARD',doorState:'CLOSED',blocksVision:true,blocksMovement:true,start:{x:470,y:300},end:{x:470,y:570}};
let door=process.env.NRI_FOG_DOORS==='1'?(await json(gm,scenePath+'/geometry','POST',doorFields,201)).obstacle:null;
const tokens = [];
for (const [index, player] of players.entries()) {
  const { token } = await json(gm, '/api/tokens', 'POST', { sceneId: scene.id, name: 'Source', x: index ? 20 : 6, y: 7, visionRadius: 5 }, 201);
  tokens.push((await json(gm, '/api/tokens/' + token.id + '/owner', 'POST', { ownerUserId: player.id })).token);
  await request(player, '/api/assets/' + asset.id, 'GET', undefined, 404);
  await request(player, '/api/assets/' + asset.id + '?variant=thumbnail', 'GET', undefined, 404);
}
if (dynamic) {
  const lighting = { ...alphaScenes[2].lighting, vision: { enabled: true, profiles: tokens.map(({ id }, index) => ({
    tokenId: id, profile: { edition: index === 0 ? '2014' : '2024', blinded: false,
      capabilities: [{ sense: 'normal' }, { sense: 'darkvision', rangeFt: 60 }] },
  })) } };
  await json(gm, scenePath + '/lighting', 'PUT', { lighting, expectedRevision: await getRevision() });
}

const browser = await chromium.launch();
try {
  const pages = [];
  for (const player of players) {
    const context = await browser.newContext();
    await context.addCookies([{ name: 'nri_session', value: player.cookie.slice('nri_session='.length), url: origin.origin }]);
    const page = await context.newPage();
    if(throttle!==1){const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:throttle});}
    await page.goto(origin.origin + '/api/ready');
    await page.evaluate(() => { document.body.replaceChildren(document.createElement('canvas')); });
    pages.push(page);
  }
  async function sample(page) {
    return page.evaluate(async path => {
      const start = performance.now();
      const response = await fetch(path, { cache: 'no-store' });
      const blob = await response.blob();
      const received = performance.now();
      if (!response.ok) return { status: response.status, httpMs: received - start };
      if (blob.type !== 'image/webp' || response.headers.get('cache-control') !== 'private, no-store') throw new Error('Invalid fog response');
      const bitmap = await createImageBitmap(blob);
      const decoded = performance.now();
      const canvas = document.querySelector('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      ctx.getImageData(0, 0, 1, 1);
      const drawn = performance.now();
      const hash = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), x => x.toString(16).padStart(2, '0')).join('');
      const digest = await hash(await blob.arrayBuffer());
      const rgbaDigest = await hash(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
      return { status: response.status, httpMs: received - start, decodeMs: decoded - received,
        drawReadbackMs: drawn - decoded, toCanvasMs: drawn - start, bytes: blob.size, digest, rgbaDigest };
    }, scenePath + '/fog');
  }
  const warmup = await Promise.all(pages.map(sample));
  assert.ok(warmup.every(s => s.status === 200));
  assert.notEqual(warmup[0].digest, warmup[1].digest);
  const rounds = [],movementMs=[],doorMs=[];
  for (let round = 0; round < sampleRounds; round++) {
    // Alternate changed and stationary projections. Both Player requests in a batch start together.
    if (round % 2 === 0) {
      const start=performance.now();
      const { tokens: moved } = await json(gm, scenePath + '/tokens/group', 'PATCH', { updates: tokens.map(token => ({
        tokenId: token.id, expectedVersion: token.version, patch: { y: 8 + round / 2 },
      })) });
      movementMs.push(performance.now()-start);
      for (const token of tokens) token.version = moved.find(current => current.id === token.id).version;
    }
    if(door){
      const start=performance.now();
      door=(await json(gm,scenePath+'/geometry/'+door.id,'PATCH',{...doorFields,doorState:round%2?'CLOSED':'OPEN',expectedVersion:door.version})).obstacle;
      doorMs.push(performance.now()-start);
    }
    rounds.push(await Promise.all(pages.map(sample)));
  }
  const all = rounds.flat();
  const quantile = (values, q) => values.toSorted((a, b) => a - b)[Math.ceil(values.length * q) - 1];
  const ok = all.filter(s => s.status === 200);
  const summary = Object.fromEntries(['httpMs', 'decodeMs', 'drawReadbackMs', 'toCanvasMs'].map(field => {
    const values = ok.map(s => s[field]);
    return [field, { p50: quantile(values, .5), p95: quantile(values, .95) }];
  }));
  await writeFile(output, JSON.stringify({ scenario: dynamic ? 'dynamic-fog-two-player-night-r3' : 'private-fog-two-player-night-v1',
    node: process.version, browser: browser.version(),
    browserCpuRate:throttle,movementMs,doorMs,sceneSize: [scene.width, scene.height], successes: ok.length, requests: all.length, summary, warmup, rounds }, null, 2));
  console.log(JSON.stringify({ successes: ok.length, requests: all.length, summary }));
  assert.equal(ok.length, all.length, 'Busy or failed fog requests');
} finally {
  await browser.close();
}
