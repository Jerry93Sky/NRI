import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { cpus, platform, release, totalmem } from 'node:os';
import type { SceneLighting } from '@nri/contracts/geometry';
import { fogLabManifest, fogLabMediaType, fogLabStrategy, type FogLabStrategy } from '@nri/contracts';
import { waitForMovableToken } from '../e2e/helpers/tabletop';

type Point = { x: number; y: number };
type Phase = { phase: string; at: number };
type Probe = { sample: string; at: number; status?: number; bytes?: number; failed?: boolean };
type Trace = { phases: Phase[]; probes: Probe[]; releasedAt: number | null };
type InstrumentedWindow = Window & { __fogTrace: Trace };
type Sample = { viewer: number; sample: string; ms: Record<string, number>; probes: Probe[]; bytes: number };
const width = 2048;
const height = 2048;
const grid = 64;
const scenario = 'greyhaven-fog-pixi-2048-v1';
const viewport = { width: 1366, height: 768 };
const canvas = (page: Page) => page.locator('.table-canvas canvas').first();
const readTrace = (page: Page) => page.evaluate(() => (window as InstrumentedWindow).__fogTrace);

async function request<T>(actor: APIRequestContext, path: string, method: 'GET' | 'POST' | 'PATCH' | 'PUT', status: number, data?: unknown): Promise<T> {
  const response = await actor.fetch(path, { method, data });
  expect(response.status(), method + ' ' + path.split('/').at(-1)).toBe(status);
  return response.json();
}

function installProbe(transport: FogLabStrategy | null) {
  const root = window as InstrumentedWindow;
  if (transport) root.__everdoorFogLab = transport;
  root.__fogTrace = { phases: [], probes: [], releasedAt: null };
  root.__everdoorFogTiming = (phase, timestamp) => {
    root.__fogTrace.phases.push({ phase, at: performance.timeOrigin + timestamp });
  };
  window.addEventListener('pointerup', (event) => {
    if (event.button === 0 && event.target instanceof HTMLCanvasElement && event.target.closest('.table-canvas')) {
      root.__fogTrace.releasedAt = performance.timeOrigin + performance.now();
    }
  }, { capture: true });
  const browserFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, location.origin);
    if (url.origin !== location.origin || !/^\/api\/scenes\/[^/]+\/fog$/.test(url.pathname)) return browserFetch(input, init);
    const sample = Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, '0')).join('');
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set('x-everdoor-fog-probe', sample);
    const probe: Probe = { sample, at: performance.timeOrigin + performance.now() };
    root.__fogTrace.probes.push(probe);
    try {
      const response = await browserFetch(input, { ...init, headers });
      probe.status = response.status;
      probe.bytes = Number(response.headers.get('content-length') ?? 0);
      return response;
    } catch (error) {
      probe.failed = true;
      throw error;
    }
  };
}

function summarize(values: number[]) {
  const ordered = values.toSorted((a, b) => a - b);
  if (!ordered.length) return null;
  const at = (fraction: number) => ordered[Math.ceil(ordered.length * fraction) - 1];
  return { count: values.length, p50: at(.5), p95: at(.95), p99: at(.99), max: ordered.at(-1) };
}

function extract(trace: Trace, viewer: number, start: number, invalidations: number): Sample | undefined {
  const invalidated = trace.phases.map((entry, index) => entry.phase === 'invalidated' && entry.at >= start ? index : -1)
    .filter(index => index !== -1)[invalidations - 1];
  if (invalidated === undefined) return undefined;
  const ordered = ['fetch-started', 'response-received', 'image-received', 'texture-ready', 'pixi-rendered', 'next-frame'];
  let cursor = invalidated;
  const phases: Record<string, number> = { invalidated: trace.phases[cursor]!.at };
  for (const phase of ordered) {
    cursor = trace.phases.findIndex((entry, index) => index > cursor && entry.at >= start && entry.phase === phase);
    if (cursor === -1) return undefined;
    phases[phase] = trace.phases[cursor]!.at;
  }
  const probes = trace.probes.filter(probe => probe.at >= start && probe.at <= phases['next-frame']!);
  const result = probes.findLast(probe => probe.status === 200 && probe.at <= phases['response-received']!);
  if (!result) return undefined;
  const elapsed = (end: string, begin: string) => phases[end]! - phases[begin]!;
  const dispatch = trace.phases.find(phase => phase.phase === 'move-dispatch' && phase.at >= start)?.at;
  const acknowledged = trace.phases.find(phase => phase.phase === 'move-acknowledged' && phase.at >= start)?.at;
  const ms = {
    ...(dispatch !== undefined && acknowledged !== undefined && {
      pointerToDispatch: dispatch - start, commandAcknowledged: acknowledged - dispatch,
    }),
    toInvalidation: phases.invalidated! - start,
    coalescingAndScheduling: result.at - phases.invalidated!,
    requestToHeaders: phases['response-received']! - result.at,
    headersToBody: elapsed('image-received', 'response-received'),
    bodyToTexture: elapsed('texture-ready', 'image-received'),
    textureToPixiRender: elapsed('pixi-rendered', 'texture-ready'),
    rendererToNextFrame: elapsed('next-frame', 'pixi-rendered'),
    toPixiRender: phases['pixi-rendered']! - start,
    toNextFrame: phases['next-frame']! - start,
  };
  return { viewer, sample: result.sample, probes: probes.map(probe => ({ ...probe, at: probe.at - start })), ms, bytes: result.bytes ?? 0 };
}

test('records normal tabletop fog updates through the actual Pixi render', async ({ browser, baseURL }, info) => {
  const players = Number(process.env.NRI_FOG_PLAYERS ?? '2');
  const rounds = Number(process.env.NRI_FOG_ROUNDS ?? '100');
  const sustainedMs = Number(process.env.NRI_FOG_MINUTES ?? '0') * 60_000;
  const intervalMs = Number(process.env.NRI_FOG_INTERVAL_MS ?? (players === 4 ? '3000' : players === 2 ? '1600' : '1100'));
  const load = process.env.NRI_FOG_LOAD ?? 'movement';
  const transport = process.env.NRI_FOG_TRANSPORT ? fogLabStrategy.parse(process.env.NRI_FOG_TRANSPORT) : null;
  if (transport) expect(baseURL).toBe('http://127.0.0.1:4256');
  expect([1, 2, 4, 6]).toContain(players);
  expect(Number.isInteger(rounds) && rounds >= 1 && rounds <= 1000).toBe(true);
  expect(Number.isFinite(sustainedMs) && sustainedMs >= 0 && sustainedMs <= 40 * 60_000).toBe(true);
  expect(Number.isInteger(intervalMs) && intervalMs >= 0 && intervalMs <= 10_000).toBe(true);
  expect(['movement', 'mixed']).toContain(load);
  const browserDevice = await browser.newBrowserCDPSession();
  const gpu = await browserDevice.send('SystemInfo.getInfo').then(info => info.gpu.auxAttributes?.glRenderer ?? info.gpu.devices[0]?.deviceString ?? 'unknown');
  await browserDevice.detach();
  const contexts = await Promise.all(Array.from({ length: players + 1 }, () => browser.newContext({ baseURL, locale: 'en-US', viewport })));
  try {
    const [manager, ...viewers] = await Promise.all(contexts.map(context => context.newPage())) as [Page, ...Page[]];
    const people = await Promise.all([manager, ...viewers].map((page, index) => request<{ user: { id: string } }>(
      page.request, '/api/auth/register', 'POST', 201,
      { email: `${crypto.randomUUID()}@example.test`, password: crypto.randomUUID(), displayName: `Fog profile ${index}` },
    )));
    const { campaign } = await request<{ campaign: { id: string } }>(manager.request, '/api/campaigns', 'POST', 201, { title: 'Fog frame profile' });
    const { invitation } = await request<{ invitation: string }>(manager.request, '/api/invitations', 'POST', 201, { campaignId: campaign.id });
    await Promise.all(viewers.map(page => request(page.request, `/api/invitations/${invitation}/accept`, 'POST', 200)));
    const { scene } = await request<{ scene: { id: string; version: number } }>(manager.request, '/api/scenes', 'POST', 201,
      { campaignId: campaign.id, title: 'Night profile', gridSize: grid });
    const route = `/api/scenes/${scene.id}`;
    const frame = await request<{ scene: { version: number } }>(manager.request, route, 'PATCH', 200,
      { width, height, gridEnabled: false, expectedVersion: scene.version });
    const map = await readFile(new URL('../../../prototypes/rebuild-r1/art/greyhaven.webp', import.meta.url));
    const upload = await manager.request.post(`/api/campaigns/${campaign.id}/assets?category=MAP`, {
      multipart: { file: { name: 'greyhaven.webp', mimeType: 'image/webp', buffer: map } },
    });
    expect(upload.status()).toBe(201);
    const { asset } = await upload.json() as { asset: { id: string } };
    await request(manager.request, route + '/background', 'PUT', 200, { assetId: asset.id, expectedVersion: frame.scene.version });
    const revision = async () => (await request<{ revision: number }>(manager.request, route + '/geometry', 'GET', 200)).revision;
    await request(manager.request, route + '/geometry/visibility-policy', 'PATCH', 200,
      { enabled: true, backgroundMapPublic: false, expectedRevision: await revision() });
    const barrier = { visibility: 'STANDARD', blocksMovement: true, blocksVision: true };
    await request(manager.request, route + '/geometry', 'POST', 201, {
      ...barrier, kind: 'WALL', doorState: null, start: { x: 704, y: 64 }, end: { x: 704, y: 416 },
    });
    const doorFields = { ...barrier, kind: 'DOOR', doorState: 'CLOSED', start: { x: 704, y: 416 }, end: { x: 704, y: 576 } };
    let { obstacle: door } = await request<{ obstacle: { id: string; version: number } }>(manager.request, route + '/geometry', 'POST', 201, doorFields);
    const rows = [7, 11, 15, 19, 23, 27];
    const tokens = [];
    for (let index = 0; index < players; index++) {
      const { token } = await request<{ token: { id: string } }>(manager.request, '/api/tokens', 'POST', 201,
        { sceneId: scene.id, name: `Torchbearer ${index + 1}`, x: 6, y: rows[index], visionRadius: 8 });
      await request(manager.request, `/api/tokens/${token.id}/owner`, 'POST', 200, { ownerUserId: people[index + 1]!.user.id });
      tokens.push(token);
    }
    const lighting: SceneLighting = {
      ambient: 'NIGHT', lights: tokens.map(({ id }, index) => ({ id: crypto.randomUUID(), tokenId: id,
        position: { x: 6 * grid, y: rows[index]! * grid }, radius: 300, brightRadius: 155, tint: '#ffc286', intensity: .9, enabled: true })),
      vision: { enabled: true },
    };
    lighting.lights.push({ id: crypto.randomUUID(), position: { x: 870, y: 450 }, radius: 250, brightRadius: 110,
      tint: '#96bfff', intensity: .8, enabled: true });
    await request(manager.request, route + '/lighting', 'PUT', 200, { lighting, expectedRevision: await revision() });
    const table = `/#campaigns/${campaign.id}/table`;
    const coldFrames = await Promise.all(viewers.map(async (page, index) => {
      expect((await page.request.get(`/api/assets/${asset.id}`)).status()).toBe(404);
      await page.addInitScript(installProbe, transport);
      await page.goto(table);
      await expect(page.locator('.live-status')).toHaveText('Live');
      await page.getByRole('button', { name: 'Fit scene', exact: true }).click();
      await expect.poll(async () => (await readTrace(page)).phases.some(entry => entry.phase === 'next-frame')).toBe(true);
      const trace = await readTrace(page);
      const frame = trace.phases.find(entry => entry.phase === 'next-frame')!;
      const probe = trace.probes.findLast(entry => entry.status === 200 && entry.at <= frame.at)!;
      return { viewer: index + 1, sample: probe.sample, requestToNextFrame: frame.at - probe.at };
    }));
    const bounds = await Promise.all(viewers.map(page => canvas(page).boundingBox()));
    const screen = (row: number, column: number, index: number): Point => {
      const b = bounds[index]!;
      const scale = Math.max(.1, Math.min(4, Math.min(b.width / width, b.height / height) * .9));
      return { x: b.x + b.width / 2 + (column * grid - width / 2) * scale,
        y: b.y + b.height / 2 + (row * grid - height / 2) * scale };
    };
    const columns = viewers.map(() => 6);
    const move = async (index: number) => {
      const page = viewers[index]!;
      const from = screen(rows[index]!, columns[index]!, index);
      const next = columns[index] === 6 ? 8 : 6;
      const to = screen(rows[index]!, next, index);
      await waitForMovableToken(page, from);
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 3 });
      await page.mouse.up();
      columns[index] = next;
    };
    const results: { event: string; samples: Sample[]; missing: number[]; failed: boolean;
      incomplete?: { viewer: number; phases: Phase[]; probes: Probe[]; releasedAt: number | null }[] }[] = [];
    const reconnectFrames: { viewer: number; navigationToNextFrameMs: number }[] = [];
    const reconnectFailures: { viewer: number; surface: boolean; visibility: string; phases: string[]; status: (number | null)[] }[] = [];
    const labChecks: string[] = [];
    const begin = Date.now();
    const deadline = begin + sustainedMs;
    const report = async () => {
      const samples = results.flatMap(result => result.samples);
      const attempts = results.flatMap(result => [...result.samples, ...(result.incomplete ?? [])]).flatMap(result => result.probes);
      const fields = new Set(samples.flatMap(sample => Object.keys(sample.ms)));
      await writeFile(info.outputPath('fog-pixi-series.json'), JSON.stringify({
        scenario,
        environment: { platform: platform(), release: release(), cpu: cpus()[0]?.model, logicalCpus: cpus().length,
          totalMemoryBytes: totalmem(), chromium: browser.version(), node: process.version, gpu, viewport, projection: 'TOP_DOWN',
          scene: { width, height, grid }, backgroundLoad: process.env.NRI_FOG_BACKGROUND ?? 'not recorded' },
        players, load, transport: transport ?? 'full-webp', intervalMs, coldFrames, reconnectFrames, reconnectFailures, labChecks,
        events: results.length, elapsedMs: Date.now() - begin, samples: samples.length,
        failures: results.filter(result => result.failed || result.missing.length).length,
        abortedRequests: attempts.filter(probe => probe.failed).length,
        byteCount: attempts.reduce((sum, probe) => sum + (probe.bytes ?? 0), 0),
        statsMs: Object.fromEntries([...fields].map(field => [field, summarize(samples.flatMap(sample => sample.ms[field] ?? []))])),
        results,
      }, null, 2));
    };
    let doorOpen = false;
    let day = false;
    for (let round = 0; (round < rounds || Date.now() < deadline) && round < 4000; round++) {
      const eventStarted = Date.now();
      await Promise.all(viewers.map(page => page.evaluate(() => {
        (window as InstrumentedWindow).__fogTrace = { phases: [], probes: [], releasedAt: null };
      })));
      const event = load === 'movement' ? 'movement' : (['movement', 'simultaneous', 'door', 'transition', 'movement'] as const)[round % 5]!;
      let start = Date.now();
      const actors = event === 'simultaneous' ? viewers.map((_, index) => index) : [0];
      let failed = false;
      try {
        if (event === 'door') {
          doorOpen = !doorOpen;
          ({ obstacle: door } = await request(manager.request, route + '/geometry/' + door.id, 'PATCH', 200,
            { ...doorFields, doorState: doorOpen ? 'OPEN' : 'CLOSED', expectedVersion: door.version }));
        } else if (event === 'transition') {
          const expectedRevision = await revision();
          day = !day;
          start = Date.now();
          await request(manager.request, route + '/lighting', 'PUT', 200,
            { lighting: { ...lighting, ambient: day ? 'DAY' : 'NIGHT' }, expectedRevision });
        } else {
          await Promise.all(actors.map(move));
          const releases = (await Promise.all(actors.map(index => readTrace(viewers[index]!)))).map(trace => trace.releasedAt);
          expect(releases.every(release => release !== null)).toBe(true);
          start = Math.min(...releases as number[]);
        }
      } catch {
        failed = true;
      }
      const measured = await Promise.all(viewers.map(async (page, index) => {
        const invalidations = event === 'simultaneous' ? actors.length : 1;
        try {
          await expect.poll(async () => {
            const trace = await readTrace(page);
            const sample = extract(trace, index + 1, start, invalidations);
            return Boolean(sample) &&
              (event !== 'movement' && event !== 'simultaneous' || !actors.includes(index) ||
                sample?.ms.commandAcknowledged !== undefined);
          }, { timeout: 12_000 }).toBe(true);
          return extract(await readTrace(page), index + 1, start, invalidations);
        } catch { return undefined; }
      }));
      const samples = measured.filter((sample): sample is Sample => sample !== undefined);
      const missing = measured.flatMap((sample, index) => sample ? [] : [index + 1]);
      const incomplete = await Promise.all(missing.map(async viewer => {
        const trace = await readTrace(viewers[viewer - 1]!);
        return { viewer, phases: trace.phases.map(phase => ({ ...phase, at: phase.at - start })),
          probes: trace.probes.map(probe => ({ ...probe, at: probe.at - start })),
          releasedAt: trace.releasedAt === null ? null : trace.releasedAt - start };
      }));
      results.push({ event, samples, failed, missing, ...(incomplete.length && { incomplete }) });
      if (round % 20 === 0) {
        await report();
        console.info(`Fog series ${round + 1}, ${results.filter(result => result.failed || result.missing.length).length} incomplete events`);
      }
      if (failed || samples.length !== viewers.length) break;
      const idle = intervalMs - (Date.now() - eventStarted);
      if (idle > 0) await new Promise(resolve => setTimeout(resolve, idle));
    }
    await report();
    expect(results.length).toBeGreaterThanOrEqual(rounds);
    expect(results.every(result => !result.failed && !result.missing.length)).toBe(true);
    if (process.env.NRI_FOG_CAPTURE === '1') await viewers[0].screenshot({ path: info.outputPath('fog-rendered.png') });
    if (load === 'mixed') {
      await Promise.all(viewers.map(async (page, index) => {
        const start = Date.now();
        try {
          await page.reload();
          await expect(page.locator('.live-status')).toHaveText('Live');
          await expect.poll(async () => (await readTrace(page)).phases.some(entry => entry.phase === 'next-frame')).toBe(true);
          const frame = (await readTrace(page)).phases.find(entry => entry.phase === 'next-frame')!;
          reconnectFrames.push({ viewer: index + 1, navigationToNextFrameMs: frame.at - start });
        } catch {
          const trace = await readTrace(page);
          reconnectFailures.push({ viewer: index + 1, surface: await canvas(page).count() > 0,
            visibility: await page.evaluate(() => document.visibilityState), phases: trace.phases.map(phase => phase.phase),
            status: trace.probes.map(probe => probe.status ?? null) });
        }
      }));
      await report();
      expect(reconnectFailures).toEqual([]);
    }
    if (transport && process.env.NRI_FOG_VERIFY_LAB === '1') {
      expect(viewers.length).toBeGreaterThanOrEqual(2);
      const requestRaster = (page: Page, base?: string, scenePath=route) => page.request.get(scenePath + '/fog', {
        headers: { 'x-everdoor-fog-lab': transport, ...(base && { 'x-everdoor-fog-lab-base': base }) },
      });
      async function parseRaster(response: Awaited<ReturnType<typeof requestRaster>>) {
        expect(response.status()).toBe(200);
        expect(response.headers()['content-type']).toBe(fogLabMediaType);
        expect(response.headers()['cache-control']).toBe('private, no-store');
        const bytes = await response.body();
        return fogLabManifest.parse(JSON.parse(bytes.subarray(4, 4 + bytes.readUInt32BE()).toString()));
      }
      const viewer = viewers[0];
      const second = viewers[1]!;
      const first = await parseRaster(await requestRaster(viewer));
      expect((await parseRaster(await requestRaster(viewer, first.revision))).base).toBe(first.revision);
      const other = await parseRaster(await requestRaster(second, first.revision));
      expect(other.base).toBeNull();
      labChecks.push('same audience reuses its own base', 'different audience receives a complete authorized frame');
      expect((await parseRaster(await requestRaster(viewer, '0'.repeat(32)))).base).toBeNull();
      labChecks.push('missing base receives a complete authorized frame');
      await request(manager.request, route + '/lighting', 'PUT', 200, { lighting: { ...lighting, ambient: 'TWILIGHT',
        vision: { enabled: true, zones: [{ id: crypto.randomUUID(), position: { x: 470, y: 440 }, radius: 64, effect: 'MAGICAL_DARKNESS' }] },
      }, expectedRevision: await revision() });
      expect((await parseRaster(await requestRaster(viewer, first.revision))).base).toBeNull();
      labChecks.push('a new magical darkness zone resets ancestry');
      const revoked = await manager.request.delete(`/api/campaigns/${campaign.id}/members/${people[1]!.user.id}`);
      expect(revoked.status()).toBe(204);
      const denied = await requestRaster(viewer, first.revision);
      expect(denied.status()).toBe(404);
      expect(denied.headers()['cache-control']).toBe('private, no-store');
      expect(await denied.json()).toEqual({ error: 'NOT_FOUND' });
      labChecks.push('revoked viewer receives no bytes of the map');
      const next = await request<{ scene: { id: string; version: number; title: string } }>(
        manager.request, route + '/duplicate', 'POST', 201);
      const newRoute = '/api/scenes/' + next.scene.id;
      const switchStarted = Date.now();
      await request(manager.request, newRoute + '/activate', 'PUT', 200, { expectedVersion: next.scene.version });
      await expect(second.locator('.scene-tab-wrap.selected .scene-tab')).toContainText(next.scene.title);
      await expect.poll(async () => (await readTrace(second)).phases.some(entry =>
        entry.phase === 'next-frame' && entry.at >= switchStarted)).toBe(true);
      expect((await requestRaster(second, other.revision)).status()).toBe(404);
      expect((await parseRaster(await requestRaster(second, other.revision, newRoute))).base).toBeNull();
      labChecks.push('scene switch denies the old scene and starts a complete frame');
      await report();
    }
  } finally { await Promise.all(contexts.map(context => context.close())); }
});
