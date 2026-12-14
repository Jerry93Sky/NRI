import { signIn } from './ford-lab-session.mjs';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium, expect } = createRequire(new URL('../apps/web/package.json', import.meta.url))(
  '@playwright/test',
);
const home = '.data/spatial-lab/';
const { creds, campaignId } = JSON.parse(readFileSync(home + 'demo.json', 'utf8'));
const sceneId = JSON.parse(readFileSync(home + 'village-' + campaignId + '.json', 'utf8')).id;
const base = (process.env.NRI_LAB_CLONE === '1' ? 'http://127.0.0.1:35613' : 'http://127.0.0.1:35513');
const { io } = createRequire(new URL('../apps/web/package.json', import.meta.url))('socket.io-client');
const { once } = await import('node:events');
assert.ok(creds.every((u) => u.email.endsWith('@example.test')));
const browser = await chromium.launch({
  args: process.platform === 'win32' ? ['--enable-gpu', '--use-angle=d3d11'] : [],
});
const errors = [];
try {
  const pages = [];
  const timing = [];
  const measure = async (name, fn) => {
    const start = performance.now();
    const value = await fn();
    timing.push([name, Math.round(performance.now() - start)]);
    return value;
  };
  const canvas = (p) => p.getByTestId('spatial-board');
  const token = (p, name) => p.locator('[data-spatial-token]').filter({ hasText: name });
  for (const [i, { email, password }] of creds.entries()) {
    const p = await browser.newPage({ locale: 'en-US', viewport: { width: 1600, height: 960 } });
    p.setDefaultTimeout(25000);
    p.on('pageerror', (e) => {
      errors.push(e.name);
      console.log(e.message.slice(0, 200));
    });
    p.on('console', (m) => {
      if (m.type() === 'error') console.log(m.text().slice(0, 200));
    });
    await signIn(p, base, { email, password });
    await p.goto(base + '/#campaigns/' + campaignId + '/table');
    await expect(p.locator('.live-status')).toHaveText('Live', { timeout: 20000 });
    const q = ['balanced', 'low', 'ultra'][i];
    const start = Date.now();
    await p.getByTestId('spatial-profile').selectOption(q);

    await expect(canvas(p)).toHaveAttribute('data-ford-figures', i ? '8' : '9', { timeout: 20000 });
    console.log(q, 'ready within', Date.now() - start);
    assert.equal(await token(p, 'Скрытый наблюдатель').count(), i ? 0 : 1);
    assert.equal(await p.locator('[data-look^="ford:"]').count(), 8);
    await p.waitForTimeout(800);
    const metrics = await canvas(p).evaluate(async (el) => {
      const samples = [];
      let last = performance.now();
      const observer = new MutationObserver(() => {
        const t = performance.now();
        samples.push(t - last);
        last = t;
      });
      observer.observe(el, { attributes: true, attributeFilter: ['data-ford-figures'] });
      await new Promise((resolve) => setTimeout(resolve, 3000));
      observer.disconnect();
      samples.shift();
      samples.sort((a, b) => a - b);
      return {
        frames: samples.length,
        ms95: Math.round(samples[Math.ceil(0.95 * samples.length) - 1]),
        over250: samples.filter((x) => x > 250).length,
      };
    });
    console.log(q, metrics);
    assert.ok(metrics.frames > 5);
    await p.screenshot({ path: home + 'village-' + q + '.png' });
    pages.push(p);
  }
  const [gm, mira, yan] = pages;
  const sp = base + '/api/scenes/' + sceneId;
  const tokens = async (p) => (await p.request.get(sp + '/tokens')).json();
  const get = async (p, name) => (await tokens(p)).find((t) => t.name === name);
  const api = async (p, id, body) =>
    p.request.patch(base + '/api/tokens/' + id, { headers: { Origin: base }, data: body });
  let rolled = false;
  const move = async (x, y) => {
    const v = await get(mira, 'Мира');
    const s = io(base, {
      transports: ['websocket'],
      autoConnect: false,
      reconnection: false,
      extraHeaders: {
        Origin: base,
        Cookie: (await mira.context().cookies()).map((c) => c.name + '=' + c.value).join('; '),
      },
    });
    try {
      s.connect();
      await once(s, 'connect', { signal: AbortSignal.timeout(6000) });
      assert.ok((await s.timeout(5000).emitWithAck('campaign:join', campaignId)).ok);
      if (!rolled) {
        const input = { campaignId, expression: '1d20', requestId: crypto.randomUUID() };
        const roll = () => s.timeout(6000).emitWithAck('dice:roll', input);
        const first = await roll();
        assert.ok(first.ok);
        assert.equal((await roll()).roll.id, first.roll.id);
        rolled = true;
        console.log('D20 and duplicate request passed');
      }
      return await measure('move ACK', () =>
        s.timeout(6000).emitWithAck('token:move', { tokenId: v.id, expectedVersion: v.version, x, y }),
      );
    } finally {
      s.disconnect();
    }
  };
  const start = async () => {
    const v = await get(mira, 'Мира');
    if (v.x !== 21 || v.y !== 31) assert.ok((await move(21, 31)).ok);
    await expect(token(mira, 'Мира')).toHaveAttribute('data-y', '31');
    await mira.waitForTimeout(800);
  };
  await start();
  const actor = await get(mira, 'Терновый вожак');
  assert.equal(actor.resources[1], null);
  assert.equal(actor.gmNote, undefined);
  assert.equal(actor.resources[0].maximum, 26);
  assert.equal(
    (await api(mira, actor.id, { expectedVersion: actor.version, marker: 'ford:dew' })).status(),
    403,
  );
  await token(gm, 'Терновый вожак').click();
  await gm.locator('.ford-notes summary').click();
  await expect(gm.locator('.ford-notes')).toContainText('Колючая лоза');
  await gm.screenshot({ path: home + 'village-card.png' });
  await gm.locator('.ford-notes summary').click();
  for (const marker of ['ford:witch', 'ford:thorn']) {
    await gm.getByTestId('ford-look').selectOption(marker);
    for (const p of pages) await expect(token(p, 'Терновый вожак')).toHaveAttribute('data-look', marker);
  }
  const hp = async (n) => {
    const t = await get(gm, 'Терновый вожак');
    t.resources[0].current = n;
    assert.ok((await api(gm, t.id, { expectedVersion: t.version, resources: t.resources })).ok());
    const began = performance.now();
    await Promise.all(pages.map(async (p,i) => {
      await expect(token(p,'Терновый вожак')).toHaveAttribute('data-hp',String(n));
      await expect(canvas(p)).toHaveAttribute('data-ford-down', n ? '0' : '1');
      timing.push(['HP '+n+' peer '+i, Math.round(performance.now()-began)]);
    }));
  };
  await hp(0);
  await mira.screenshot({ path: home + 'village-down.png' });
  await hp(actor.resources[0].maximum);
  console.log('look, resource, collapse and recovery OK');
  await mira.getByRole('button', { name: 'Nearby doors' }).click();
  for (const action of ['Open', 'Close']) {
    const next = action === 'Open' ? 'Close' : 'Open';
    const door = (a) => mira.getByRole('button', { name: new RegExp('^' + a + ' door') });
    if (action === 'Open') assert.equal((await move(21, 29)).error, 'MOVE_BLOCKED');
    await door(action).waitFor();
    {
      const before = performance.now();
      await door(action).click();
      await expect(door(next)).toBeVisible();
      timing.push([action + ' UI', Math.round(performance.now() - before)]);
      await yan.waitForTimeout(800);
      assert.equal(
        (await (await yan.request.get(sp + '/spatial')).json()).segments.find((s) => s.kind === 'DOOR').open,
        action === 'Open',
      );
      if (action === 'Open') {
        assert.ok((await move(21, 29)).ok);
        await expect(token(yan, 'Мира')).toHaveAttribute('data-y', '29');
        await yan.waitForTimeout(600);
        await yan.screenshot({ path: home + 'village-open.png' });
        await start();
      }
    }
  }
  await mira.getByRole('button', { name: 'Nearby doors' }).click();
  const m = token(mira, 'Мира');
  await m.click();
  const box = await m.boundingBox();
  const clickTime = performance.now();
  await mira.mouse.click(box.x + box.width / 2 + 40, box.y + box.height * 0.8 + 50);
  await expect(m).not.toHaveAttribute('data-y', '31');
  const current = await m.getAttribute('data-y');
  await expect(token(yan, 'Мира')).toHaveAttribute('data-y', current);
  timing.push(['click to peer DOM confirmed', Math.round(performance.now() - clickTime)]);
  const reloadTime = performance.now();
  await yan.reload();
  await expect(canvas(yan)).toHaveAttribute('data-ford-figures', '8', { timeout: 25000 });
  await expect(token(yan, 'Мира')).toHaveAttribute('data-y', current);
  timing.push(['reload to figures', Math.round(performance.now() - reloadTime)]);
  console.log('local timing ms', JSON.stringify(timing));
  await yan.getByTestId('spatial-profile').selectOption('classic');
  await yan.locator('.table-canvas canvas').waitFor();
  await yan.getByTestId('spatial-profile').selectOption('balanced');
  await expect(canvas(yan)).toHaveAttribute('data-ford-figures', '8', { timeout: 25000 });
  await start();
  assert.deepEqual(errors, []);
  console.log('door, peer, reload and Classic OK');
} finally {
  await browser.close();
}
