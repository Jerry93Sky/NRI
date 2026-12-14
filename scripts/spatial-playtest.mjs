import { createRequire } from 'node:module';
import { writeFileSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';
const web = createRequire(new URL('../apps/web/package.json', import.meta.url));
const { chromium, expect } = web('@playwright/test');
const { io } = web('socket.io-client');
const origin = 'http://127.0.0.1:35513',
  base = 'http://127.0.0.1:35514';
export async function runLab(env, home) {
  assert.equal(env.WEB_ORIGIN, origin);
  assert.equal(new URL(env.DATABASE_URL).port, '35515');
  let api, preview, browser;
  const peers = [];
  async function boot(id) {
    if (api) {
      const stop = once(api, 'exit');
      api.kill();
      await stop;
    }
    assert.ok(
      !(await fetch(base + '/api/ready')
        .then(() => true)
        .catch(() => false)),
      'Port in use',
    );
    api = spawn(process.execPath, ['dist/index.js'], {
      cwd: 'apps/server',
      env: { ...env, SPATIAL_DEMO_CAMPAIGN_ID: id ?? '' },
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    for (let n = 0; n < 100; n++) {
      await wait(150);
      if (api.exitCode !== null) throw Error('API stopped');
      if (
        await fetch(base + '/api/ready')
          .then((r) => r.ok)
          .catch(() => false)
      )
        return;
    }
    throw Error('API did not start');
  }
  const users = [];
  try {
    await boot();
    async function req(i, path, data, method = data ? 'POST' : 'GET', status) {
      const response = await fetch(base + '/api' + path, {
        method,
        headers: {
          ...(data ? { 'content-type': 'application/json', 'Idempotency-Key': randomUUID() } : {}),
          ...(users[i] ? { cookie: users[i].cookie } : {}),
        },
        body: data ? JSON.stringify(data) : undefined,
      });
      const json = response.status === 204 ? {} : await response.json();
      if (status ? response.status !== status : !response.ok)
        throw Error(method + ' ' + path + ' ' + response.status + ' ' + json.error);
      if (path === '/auth/register')
        users.push({
          id: json.user.id,
          cookie: response.headers
            .getSetCookie()
            .find((s) => s.startsWith('nri_session='))
            .split(';')[0],
        });
      return json;
    }
    const gm = (...args) => req(0, ...args);
    const creds = [];
    for (const displayName of ['Ведущий', 'Мира', 'Ян']) {
      const account = { email: randomUUID() + '@example.test', password: randomUUID(), displayName };
      await req(-1, '/auth/register', account);
      creds.push(account);
    }
    const packageVersion = '0.3.0',
      pin = (await gm('/rulesets/builtins')).items.find(
        (v) => v.pin.packageId === 'everdoor.dnd-2014' && v.pin.version === packageVersion,
      ).pin;
    const { campaign } = await gm('/campaigns', { title: 'Ольховый брод · лаборатория', rulesPin: pin });
    const campaignId = campaign.id,
      cp = '/campaigns/' + campaignId;
    const { scene } = await gm('/scenes', { campaignId, title: 'Ольховый брод · 3D', gridSize: 64 });
    const sceneId = scene.id,
      sp = '/scenes/' + sceneId;
    await gm(
      sp,
      { expectedVersion: scene.version, width: 1280, height: 960, unitLabel: 'ft', unitsPerCell: 5 },
      'PATCH',
    );
    const geometry = () => gm(sp + '/geometry');
    await gm(
      sp + '/geometry/visibility-policy',
      { expectedRevision: (await geometry()).revision, enabled: false, backgroundMapPublic: true },
      'PATCH',
    );
    await gm(
      sp + '/geometry/movement-policy',
      { expectedRevision: (await geometry()).revision, enabled: true },
      'PATCH',
    );
    const segment = async (x, y, X, Y, door = false) =>
      (
        await gm(sp + '/geometry', {
          kind: door ? 'DOOR' : 'WALL',
          doorState: door ? 'CLOSED' : null,
          visibility: 'STANDARD',
          blocksMovement: true,
          blocksVision: true,
          start: { x: x * 64, y: y * 64 },
          end: { x: X * 64, y: Y * 64 },
        })
      ).obstacle;
    const gate = await segment(10, 6, 10, 9, true);
    for (const v of [
      [10, 3, 10, 6],
      [10, 9, 10, 11],
      [10, 11, 17, 11],
      [17, 11, 17, 3],
      [17, 3, 10, 3],
    ])
      await segment(...v);
    const heroes = [];
    for (const i of [1, 2]) {
      const { invitation } = await gm('/invitations', { campaignId });
      await req(i, '/invitations/' + invitation + '/accept', undefined, 'POST');
      const name = creds[i].displayName;
      const d = '/character-creation-drafts';
      const draft = await req(i, d, {
        name,
        edition: '2014',
        packageVersion,
        step: 13,
        profile: { biography: '', portrait: null, columns: 1 },
        choices: {
          classId: 'fighter',
          originId: 'human',
          backgroundId: 'acolyte',
          method: 'standard-array',
          strength: 15,
          dexterity: 13,
          constitution: 14,
          intelligence: 8,
          wisdom: 12,
          charisma: 10,
          classSkills: ['athletics', 'history'],
          equipment: 'kit',
        },
      });
      const { template } = await req(i, d + '/' + draft.id + '/finish', { expectedRevision: draft.revision });
      const { admission } = await req(i, cp + '/character-admissions', {
        templateId: template.id,
        expectedTemplateRevision: template.revision,
      });
      const {
        admission: { characterId },
      } = await gm(cp + '/character-admissions/' + admission.id + '/decision', {
        decision: 'APPROVE',
        expectedRevision: admission.revision,
      });
      const { token } = await gm('/tokens', {
        sceneId,
        name,
        x: i === 1 ? 9 : 6,
        y: i === 1 ? 7 : 9,
        color: i === 1 ? '#406785' : '#51704c',
        visionRadius: 10,
      });
      const { token: owned } = await gm('/tokens/' + token.id + '/owner', { ownerUserId: users[i].id });
      await gm(
        cp + '/tokens/' + token.id + '/character',
        { expectedTokenVersion: owned.version, characterId },
        'PATCH',
      );
      assert.equal((await req(i, cp + '/characters/' + characterId)).character.name, name);
      heroes.push({ id: token.id, characterId, name });
    }
    const { token: npc } = await gm('/tokens', {
      sceneId,
      name: 'Звонарь',
      x: 13,
      y: 5,
      resources: [
        { label: 'HP', current: 12, maximum: 12, visible: true },
        { label: 'GM', current: 2, maximum: 2, visible: false },
      ],
    });
    const { token: hidden } = await gm('/tokens', {
      sceneId,
      name: 'Скрытый наблюдатель',
      hidden: true,
      x: 1,
      y: 1,
    });
    const tokens = (i) => req(i, sp + '/tokens');
    for (const i of [1, 2]) assert.ok(!(await tokens(i)).some((t) => t.id === hidden.id));
    writeFileSync(home + '/demo.json', JSON.stringify({ campaignId, sceneId, creds }, null, 2), {
      mode: 0o600,
    });
    console.log('Campaign, approved characters, NPC, geometry and hidden token OK');
    if (process.argv.includes('--seed-only')) return;
    await req(1, sp + '/spatial', undefined, 'GET', 404);
    await boot(campaignId);
    await req(-1, sp + '/spatial', undefined, 'GET', 401);
    for (const enabled of [true, false]) {
      await gm(
        sp + '/geometry/visibility-policy',
        { expectedRevision: (await geometry()).revision, enabled, backgroundMapPublic: !enabled },
        'PATCH',
      );
      if (enabled) await req(1, sp + '/spatial', undefined, 'GET', 404);
    }
    for (const i of [1, 2]) assert.equal((await req(i, sp + '/spatial')).segments.length, 6);
    await req(-1, '/auth/register', {
      displayName: 'Observer',
      email: randomUUID() + '@example.test',
      password: randomUUID(),
    });
    await req(3, sp + '/spatial', undefined, 'GET', 404);
    users.pop();
    const sessions = await Promise.all(
      users.map(async (u) => {
        const s = io(base, {
          autoConnect: false,
          reconnection: false,
          transports: ['websocket'],
          extraHeaders: { cookie: u.cookie },
        });
        peers.push(s);
        s.connect();
        await once(s, 'connect', { signal: AbortSignal.timeout(8000) });
        assert.equal((await s.timeout(5000).emitWithAck('campaign:join', campaignId)).ok, true);
        return s;
      }),
    );
    const liveToken = async (id) => (await tokens(0)).find((o) => o.id === id);
    const move = (i, v, x, y) =>
      sessions[i]
        .timeout(7000)
        .emitWithAck('token:move', { tokenId: v.id, expectedVersion: v.version, x, y });
    const mira = await liveToken(heroes[0].id),
      yan = await liveToken(heroes[1].id);
    assert.equal((await move(2, mira, 8, 7)).error, 'FORBIDDEN');
    const blocked = await move(1, mira, 11, 7);
    assert.ok(blocked.error);
    const gateAction = { tokenId: mira.id, state: 'OPEN', expectedVersion: gate.version };
    await req(2, sp + '/doors/' + gate.id, gateAction, 'PATCH', 404);
    await req(1, sp + '/doors/' + gate.id, gateAction, 'PATCH');
    assert.ok((await req(2, sp + '/spatial')).segments.find((s) => s.id === gate.id).open);
    const moved = await Promise.all([move(1, mira, 11, 7), move(2, yan, 7, 9), move(0, npc, 14, 5)]);
    assert.ok(
      moved.every((r) => r.ok),
      JSON.stringify(moved.map((r) => r.error)),
    );
    assert.ok((await move(1, mira, 8, 7)).error);
    const roll = { campaignId, expression: '1d20', requestId: randomUUID() };
    const observers = sessions.map((s) => once(s, 'dice:result', { signal: AbortSignal.timeout(7000) }));
    const ack = await sessions[1].timeout(7000).emitWithAck('dice:roll', roll);
    assert.ok(ack.ok);
    for (const [r] of await Promise.all(observers)) assert.equal(r.id, ack.roll.id);
    assert.equal((await sessions[1].timeout(7000).emitWithAck('dice:roll', roll)).roll.id, ack.roll.id);
    const init = await gm(cp + '/initiative/start', {
      sceneId,
      entries: [mira, yan, npc].map((v, j) => ({ tokenId: v.id, label: v.name, score: 18 - j })),
    });
    const hit = async () =>
      gm('/tokens/' + npc.id + '/resources/adjust', {
        expectedVersion: (await liveToken(npc.id)).version,
        resourceIndex: 0,
        delta: -1,
      });
    await hit();
    const publicNpc = (await tokens(1)).find((t) => t.id === npc.id);
    assert.equal(publicNpc.resources[0].current, 11);
    assert.equal(publicNpc.resources[1], null);
    const turn = await gm(cp + '/initiative/advance', { expectedVersion: init.tracker.version });
    await gm(cp + '/initiative/stop', { expectedVersion: turn.tracker.version });
    console.log(
      'Door, collision, ownership, stale command, simultaneous movement, public d20 replay, initiative OK',
    );
    for (const s of sessions) s.disconnect();
    const snapshot = async () => JSON.stringify((await tokens(0)).sort((a, b) => a.id.localeCompare(b.id)));
    const before = await snapshot();
    await boot(campaignId);
    assert.equal(await snapshot(), before);
    assert.equal((await tokens(2)).find((t) => t.id === mira.id).x, 11);
    console.log('API restart, session and token positions OK');
    // The existing published Map Studio building is protected. Only Classic can open these floors.
    const { document: doc } = JSON.parse(
      readFileSync('docs/releases/r62-building-evidence/alder-lantern.map.json', 'utf8'),
    );
    const { project } = await gm('/map-studio/projects', doc);
    const { sceneId: tavern } = await gm('/map-studio/projects/' + project.id + '/publish', {
      campaignId,
      revision: project.revision,
      projection: 'TOP_DOWN',
      requestId: randomUUID(),
    });
    const activate = async (id) =>
      gm(
        '/scenes/' + id + '/activate',
        { expectedVersion: (await gm(cp + '/scenes')).find((s) => s.id === id).version },
        'PUT',
      );
    const transfer = async (v, from, to, x, y) =>
      gm('/tokens/' + v.id + '/transfer', {
        expectedVersion: (await gm('/scenes/' + from + '/tokens')).find((t) => t.id === v.id).version,
        sourceSceneId: from,
        destinationSceneId: to,
        x,
        y,
      });
    await activate(tavern);
    await req(1, sp + '/spatial', undefined, 'GET', 404);
    await req(1, '/scenes/' + tavern + '/spatial', undefined, 'GET', 404);
    const stair = doc.buildings[0].stairs[0];
    await transfer(mira, sceneId, tavern, stair.from.x / doc.grid.size, stair.from.y / doc.grid.size);
    await transfer(yan, sceneId, tavern, 3, 4);
    async function traverse(id) {
      const root = '/scenes/' + id;
      const option = (await req(1, root + '/stairs')).find((t) => t.tokenId === mira.id);
      assert.ok(option);
      const expectedVersion = (await gm(root + '/tokens')).find((t) => t.id === mira.id).version;
      return req(1, root + '/stairs/traverse', {
        tokenId: mira.id,
        stairId: option.stairId,
        expectedVersion,
      });
    }
    const upper = await traverse(tavern);
    assert.equal(upper.tokenId, mira.id);
    await req(2, '/scenes/' + upper.sceneId + '/objects', undefined, 'GET', 404);
    assert.ok((await gm('/scenes/' + tavern + '/tokens')).some((t) => t.id === yan.id));
    assert.equal((await traverse(upper.sceneId)).sceneId, tavern);
    await transfer(mira, tavern, sceneId, 11, 7);
    await transfer(yan, tavern, sceneId, 7, 9);
    await activate(sceneId);
    console.log(
      'Map Studio publication, GM transfer, stairs up/down, identity, other player floor separation OK',
    );
    if (process.argv.includes('--api-only')) return;
    preview = spawn(
      process.execPath,
      [
        'node_modules/vite/bin/vite.js',
        'preview',
        '--outDir',
        '../../.data/spatial-lab/web',
        '--host',
        '127.0.0.1',
        '--port',
        '35513',
        '--strictPort',
      ],
      { cwd: 'apps/web', env, windowsHide: true, stdio: ['ignore', 'ignore', 'inherit'] },
    );
    for (let n = 0; n < 100; n++) {
      await wait(100);
      if (preview.exitCode !== null) throw Error('preview unavailable');
      if (
        await fetch(origin)
          .then((r) => r.ok)
          .catch(() => false)
      )
        break;
    }
    browser = await chromium.launch({
      args: process.platform === 'win32' ? ['--enable-gpu', '--use-angle=d3d11'] : [],
    });
    const errors = [];
    const pages = await Promise.all(
      users.map(async (u, i) => {
        const p = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
        p.setDefaultTimeout(15500);
        p.on('pageerror', (e) => errors.push(e.name));
        await p
          .context()
          .addCookies([{ name: 'nri_session', value: u.cookie.split('=')[1], url: origin, httpOnly: true }]);
        await p.goto(origin + '/#campaigns/' + campaignId + '/table');
        await expect(p.locator('.live-status')).toHaveText('Live', { timeout: 20000 });
        await p.screenshot({ path: home + '/classic' + i + '.png' });
        return p;
      }),
    );
    const [host, first, second] = pages;
    const ready = async (p, q) => {
      await p.getByTestId('spatial-profile').click({ trial: true });
      await p.getByTestId('spatial-profile').selectOption(q);
      await p.locator('[data-spatial-ready=true]').waitFor();
      await wait(650);
    };
    const anchor = (p, id) => p.locator('[data-spatial-token="' + id + '"]');
    await Promise.all([ready(first, 'low'), ready(second, 'ultra')]);
    for (const p of [first, second]) {
      assert.equal(await anchor(p, hidden.id).count(), 0);
      assert.equal(await anchor(p, mira.id).getAttribute('data-movable'), String(p === first));
      await p.screenshot({ path: home + (p === first ? '/low.png' : '/ultra.png') });
    }
    await host.screenshot({ path: home + '/classic.png' });
    async function go(p, v, x, y) {
      await anchor(p, v.id).click();
      const point = await p.getByTestId('spatial-board').evaluate(
        (el, [x, y]) => {
          const d = el.dataset,
            r = el.getBoundingClientRect();
          return [
            r.left + Number(d.originX) + x * d.axisXx + y * d.axisYx,
            r.top + Number(d.originY) + x * d.axisXy + y * d.axisYy,
          ];
        },
        [x, y],
      );
      await p.mouse.click(...point);
      await expect(anchor(p, v.id)).toHaveAttribute('data-x', String(x), { timeout: 8000 });
    }
    await go(first, mira, 12, 7);
    await expect(anchor(second, mira.id)).toHaveAttribute('data-x', '12');
    await ready(host, 'balanced');
    await hit();
    for (const p of pages) await expect(anchor(p, npc.id)).toHaveAttribute('data-hp', '10');
    await first.context().setOffline(true);
    await expect(first.locator('.live-status')).not.toHaveText('Live', { timeout: 30000 });
    await go(host, npc, 15, 5);
    await first.context().setOffline(false);
    await expect(first.locator('.live-status')).toHaveText('Live', { timeout: 30000 });
    await expect(anchor(first, npc.id)).toHaveAttribute('data-x', '15');
    await host.screenshot({ path: home + '/balanced.png' });
    await first.reload();
    await first.locator('[data-spatial-ready=true]').waitFor();
    await expect(anchor(first, mira.id)).toHaveAttribute('data-x', '12');
    await first.getByRole('button', { name: 'Character Studio', exact: true }).click();
    await expect(first.getByRole('dialog', { name: 'Character Studio' })).toContainText('Мира');
    await first.keyboard.press('Escape');
    await second.getByTestId('spatial-profile').selectOption('classic');
    await second.locator('.table-canvas canvas').waitFor();
    await ready(second, 'balanced');
    await expect(anchor(second, mira.id)).toHaveAttribute('data-x', '12');
    assert.deepEqual(errors, []);
    console.log('Classic, Low, Balanced, Ultra, browser movement, NPC, peer state, sheet & reload OK');
  } finally {
    peers.forEach((s) => s.disconnect());
    await browser?.close();
    preview?.kill();
    api?.kill();
  }
}
