import { signIn } from './ford-lab-session.mjs';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium, expect } = createRequire(process.cwd() + '/apps/web/package.json')('@playwright/test');
const home = '.data/spatial-lab/',
  origin = (process.env.NRI_LAB_CLONE === '1' ? 'http://127.0.0.1:35613' : 'http://127.0.0.1:35513');
const { creds, campaignId } = JSON.parse(readFileSync(home + 'demo.json', 'utf8'));
assert.ok(creds.every((u) => u.email.endsWith('@example.test')));
const browser = await chromium.launch({ args: ['--enable-gpu', '--use-angle=d3d11'] });
const errors = [];
const race = process.argv.includes('--door-race');
let door404 = 0,
  aborted = 0;
async function open(i) {
  const p = await browser.newPage({ viewport: { width: 1600, height: 940 }, locale: 'ru-RU' });
  if (i && race) {
    // Deterministic transport queue at scene boundaries. Preserve the native abort signal.
    await p.addInitScript(() => {
      const send = window.fetch;
      window.fetch = async (path, init) => {
        if (String(path).endsWith('/doors') && (!init?.method || init.method === 'GET')) {
          await new Promise((resolve) => setTimeout(resolve, 1100));
          if (init?.signal?.aborted) console.debug('door request cancelled');
        }
        return send(path, init);
      };
    });
    p.on('console', (m) => {
      if (m.text() === 'door request cancelled') aborted++;
    });
    p.on('response', (res) => {
      if (res.status() === 404 && res.url().endsWith('/doors')) door404++;
    });
  }
  p.on('pageerror', (e) => {
    errors.push(e.name);
    console.log(String(e).slice(0, 200));
  });
  if (process.argv.includes('--audit')) {
    const log = (...args) => console.log('scope', Date.now(), i, ...args);
    p.on('websocket', (ws) =>
      ws.on('framereceived', ({ payload }) => {
        if (typeof payload !== 'string' || !payload.startsWith('42[')) return;
        const [event, data] = JSON.parse(payload.slice(2));
        if (
          [
            'scene:activated',
            'scene:visibility:invalidated',
            'spatial:invalidated',
            'campaign:membership_changed',
          ].includes(event)
        )
          log(event, data?.sceneId ?? data?.scene?.id);
      }),
    );
    p.on('request', (req) => {
      if (req.url().endsWith('/doors')) log('read', new URL(req.url()).pathname);
    });
    p.on('response', (res) => {
      if (res.url().endsWith('/doors')) log('status', res.status(), new URL(res.url()).pathname);
    });
  }
  p.on('response', (r) => {
    if (r.status() >= 400) console.log(r.status(), new URL(r.url()).pathname.split('/').pop());
  });
  p.setDefaultTimeout(7500);
  const { email, password } = creds[i];
  await signIn(p, origin, { email, password });
  await p.goto(origin + '/#campaigns/' + campaignId + '/table');
  await p.getByTestId('spatial-profile').selectOption(i ? 'low' : 'balanced');
  await p.locator('[data-spatial-ready=true]').waitFor({ timeout: 26000 });
  return p;
}
const shot = async (p, id) => {
  await p.waitForTimeout(360);
  await p.screenshot({ path: home + 'ws-' + id + '.png' });
};
let g;
try {
  g = await open(0);

  const click = (s) => g.locator('.ws').getByText(s, { exact: true }).first().click();
  await g.locator('.ws-open').click();
  await g.locator('.ws nav button').last().click();
  await shot(g, 'wheel');
  await g.locator('.ws-wheel button').first().click();
  await shot(g, 'camp');
  const scenes = async () =>
    await (await g.request.get(origin + '/api/campaigns/' + campaignId + '/scenes')).json();
  const original = (await scenes()).find((s) => s.isActive);
  assert.ok(
    !(await (await g.request.get(origin + '/api/campaigns/' + campaignId + '/initiative')).json()).tracker
      ?.active,
    'End demo encounter before running',
  );
  assert.ok(original.title.endsWith('Деревня'));
  await g.locator('.ws-library').click();
  await shot(g, 'library');
  await g.locator('.ws-grid button').first().click();
  await click('Сохранить набор');
  const kitName = 'Ночлег ' + Date.now();
  await g.locator('.ws input[placeholder=Название]').fill(kitName);
  await click('Сохранить');
  await g.locator('.ws aside').waitFor({ state: 'hidden' });
  await g.locator('.ws header button').first().click();
  const title = 'Привал ' + Date.now().toString().slice(-6);
  await g.locator('.ws input[placeholder=Название]').fill(title);
  await click('Создать пустую карту');
  await g.locator('.ws-open').waitFor({ timeout: 16000 });
  await g.locator('.ws-open').click();
  await expect(g.locator('.ws header')).toContainText(title);
  const draft = (await scenes()).find((s) => s.title.endsWith(title));
  const url = origin + '/api/scenes/' + draft.id;
  if (process.argv.includes('--audit')) console.log('maps', original.id, draft.id);
  const read = async (p) => (await (await p.request.get(url + '/spatial')).json()).studio;
  let extra = 0;
  const rev = async (n) => expect(g.locator('.ws')).toHaveAttribute('data-revision', String(n + extra));
  const canvas = g.getByTestId('spatial-board');
  await g.locator('.ws-library').click();
  await click('Мои наборы');
  await g.getByLabel('Наборы карты').selectOption(original.id);
  await click(kitName);
  await expect(g.locator('.ws-actions')).toBeVisible();
  await g.keyboard.press('Escape');
  const originalMap = origin + '/api/scenes/' + original.id + '/spatial';
  const source = (await (await g.request.get(originalMap)).json()).studio;
  source.private.kits = source.private.kits.filter((k) => k.name !== kitName);
  assert.ok((await g.request.put(originalMap, { headers: { Origin: origin }, data: source })).ok());
  await canvas.evaluate((el) => {
    window.boardMs = [];
    let last = performance.now();
    window.sample = new MutationObserver(() => {
      const t = performance.now();
      window.boardMs.push(t - last);
      last = t;
    });
    window.sample.observe(el, { attributes: true, attributeFilter: ['data-ford-figures'] });
  });
  await g.evaluate(() => {
    window.framesMs = [];
    let last = performance.now();
    function tick(t) {
      if (t > last) window.framesMs.push(t - last);
      last = t;
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  });
  await g.locator('.ws nav button').last().click();
  await g.locator('.ws-wheel button').first().click();
  await click('Поставить');
  await rev(1);
  assert.equal((await read(g)).props.length, 7);
  await g.waitForTimeout(500);
  await g.mouse.dblclick(694, 421, { delay: 65 });
  await shot(g, 'detail');
  await g.locator('.ws-right').waitFor();
  await g.locator('[title="Материал 2"]').click();
  if (process.argv.includes('--audit')) {
    const fields = g.locator('.ws-right input[type=range]');
    await fields.nth(0).press('ArrowRight');
    await fields.nth(1).press('ArrowRight');
  }
  await click('Готово');
  await rev(2);
  await g.locator('button[title="Отменить правку карты"]').click();
  await rev(3);
  await g.locator('.ws button[title="Повторить"]').click();
  await rev(4);
  const now = await read(g);
  assert.equal(now.props.filter((p) => p.material === 1).length, 1);
  const result = await g.request.put(url + '/spatial', {
    headers: { Origin: origin },
    data: { ...now, revision: 0 },
  });
  assert.equal(result.status(), 409);
  console.log('edit and history ok');
  if (process.argv.includes('--audit')) {
    const edited = now.props.find((p) => p.material === 1);
    assert.ok(edited.scale !== 1 && edited.angle !== 0);
    const next = async () => {
      extra++;
      await rev(4);
    };
    const hit = async () => {
      await g.waitForTimeout(640);
      await g.mouse.click(694, 421);
    };
    await hit();
    await click('Копировать');
    await click('Поставить');
    await next();
    assert.equal((await read(g)).props.length, 14);
    await hit();
    await click('Удалить');
    await next();
    assert.equal((await read(g)).props.length, 7);
    const undo = async () => {
      await g.locator('button[title="Отменить правку карты"]').click();
      await next();
    };
    await undo();
    await undo();
    await hit();
    await click('Разгруппировать');
    await next();
    assert.equal(new Set((await read(g)).props.map((p) => p.group)).size, 7);
    await undo();
    await g.locator('.ws-library').click();
    await click('Отдельные предметы →');
    await g.locator('.ws-shelf button').first().click();
    await g.locator('.ws-right .ws-gold, .ws-actions .ws-gold').first().click();
    await next();
    assert.equal((await read(g)).props.length, 8);
    await undo();
    console.log('scale, rotation, copy, delete, ungroup, item OK');
  }

  await g.locator('.ws nav button').nth(2).click();
  await click('Лесная поляна с домом');
  await click('Поставить');
  await rev(5);
  await g.locator('.ws nav button').nth(3).click();
  await g.locator('[data-time="sunset"]').click();
  await click('Применить для всех');
  await rev(6);
  await shot(g, 'glade');
  await g.locator('.ws header button').nth(2).click();
  await g.getByText('＋ Из бестиария', { exact: true }).click();
  await g.locator('.ws aside button').first().click();
  await g.mouse.click(1150, 480);
  await rev(7);
  await expect(g.locator('[data-look="ford:thorn"]')).toHaveCount(1);
  await g.getByText('＋ Из бестиария', { exact: true }).click();
  await g.locator('.ws aside button').nth(3).click();
  await g.mouse.click(1250, 560);
  await rev(8);
  await click('Область засады');
  await g.mouse.click(760, 560);
  await rev(9);
  await shot(g, 'ambush');
  const samples = await g.evaluate(() => window.framesMs.sort((a, b) => a - b));
  console.log(
    'edit and NPC RAF ms',
    samples.length,
    samples[Math.floor(0.95 * samples.length)],
    samples.at(-1),
    samples.filter((x) => x > 250).length,
  );
  const frames = await g.evaluate(() => {
    window.sample.disconnect();
    return window.boardMs.slice(1).sort((a, b) => a - b);
  });
  assert.ok(frames.length > 10);
  console.log(
    'canvas updates',
    frames.length,
    frames[Math.ceil(frames.length * 0.95) - 1],
    frames.at(-1),
    frames.filter((t) => t > 250).length,
  );
  if (process.argv.includes('--audit'))
    writeFileSync(home + 'studio-' + Date.now() + '.json', JSON.stringify({ raf: samples, canvas: frames }));
  console.log('draft ready', title);
  const a = await open(1),
    b = await open(2);
  assert.equal((await a.request.get(url + '/spatial')).status(), 404);
  assert.equal(
    (await b.request.put(url + '/spatial', { headers: { Origin: origin }, data: now })).status(),
    403,
  );
  const originalPath = origin + '/api/scenes/' + original.id;
  const actors = async (path) => await (await g.request.get(path + '/tokens')).json();
  const heroes = (await actors(originalPath)).filter((t) => t.ownerUserId);
  assert.equal(heroes.length, 2);
  const restore = async (completed) => {
    const api = async (path, data, method = 'POST') => {
      const r = await g.request.fetch(origin + '/api/' + path, { method, headers: { Origin: origin }, data });
      assert.ok(r.ok(), path + ' ' + r.status());
    };
    const {tracker,entries} = await (await g.request.get(origin + '/api/campaigns/' + campaignId + '/initiative')).json();
    // The projected tracker has no sceneId. Only stop a fight on our own temporary map.
    const roster = new Set((await actors(url)).map(t => t.id));
    if (tracker?.active && entries.length && entries.every(e => roster.has(e.tokenId)) &&
        (await scenes()).some(scene => scene.id === draft.id && scene.isActive))
      await api('campaigns/' + campaignId + '/initiative/stop', { expectedVersion: tracker.version });
    for (const t of await actors(url)) {
      const old = heroes.find((o) => o.id === t.id);
      if (old)
        await api('tokens/' + t.id + '/transfer', {
          sourceSceneId: draft.id,
          destinationSceneId: original.id,
          x: old.x,
          y: old.y,
          expectedVersion: t.version,
        });
    }
    const prev = (await scenes()).find((s) => s.id === original.id);
    if (!prev.isActive)
      await api('scenes/' + original.id + '/activate', { expectedVersion: prev.version }, 'PUT');
    // Let both clients switch their live view before archiving the previous map.
    if (completed && !prev.isActive) {
      for (const peer of [a,b]) {
        const figures = await (await peer.request.get(originalPath + '/tokens')).json();
        await expect(peer.locator('[data-ford-figures="' + figures.length + '"]')).toHaveCount(1, {timeout:30000});
      }
    }
    const current = (await scenes()).find((s) => s.id === draft.id);
    if (current && !current.isActive)
      await api('scenes/' + current.id + '/archive', { expectedVersion: current.version }, 'PUT');
    console.log('village restored');
    if (race) {
      await g.waitForTimeout(1700);
      console.log('delayed doors', door404, aborted);
      assert.equal(door404, 0);
      assert.ok(aborted > 0);
    }
  };
  let completed = false;
  try {
    for (const [i, t] of heroes.entries()) {
      await click('Перенести героя');
      await g.locator('.ws aside select').selectOption(original.id);
      await click('Перенести · ' + t.name);
      await g.mouse.click(620 + i * 130, 700);
      await expect(g.locator('[data-spatial-token="' + t.id + '"]')).toHaveCount(1);
    }
    await click('Показать карту игрокам');
    await expect.poll(async () => (await scenes()).find((s) => s.id === draft.id).isActive).toBe(true);
    for (const p of [a, b]) {
      const peer = await read(p);
      assert.equal(peer.private, undefined);
      assert.equal(peer.props.length, 46);
      const tokens = await (await p.request.get(url + '/tokens')).json();
      assert.equal(tokens.length, 2);
      await expect(p.locator('[data-ford-figures="2"]')).toHaveCount(1, { timeout: 16000 });
    }
    console.log('transfer and visibility ok');
    for (const [i, input] of (await g.locator('.ws-list input').all()).entries())
      await input.fill(String(i * 3 + 7));
    await g.getByPlaceholder('Заметка мастера').fill('Сигнал у тропы');
    await click('Сохранить подготовку');
    await rev(10);
    assert.equal((await read(g)).private.note, 'Сигнал у тропы');
    assert.equal((await read(a)).private, undefined);
    const headers = { Origin:origin };
    const field = g.getByPlaceholder('Заметка мастера');
    await field.fill('Личный черновик');
    const remote = await read(g);
    remote.private.note = 'Подготовка второго мастера';
    assert.ok((await g.request.put(url+'/spatial',{headers,data:remote})).ok());
    await rev(11);
    await expect(field).toHaveValue('Личный черновик');
    await expect(g.getByText('Начать встречу',{exact:true})).toBeDisabled();
    await click('Загрузить с сервера');
    await expect(field).toHaveValue(remote.private.note);
    const stale = await g.request.post(origin+'/api/tokens',{headers,data:{
      sceneId:draft.id,studioRevision:remote.revision,name:'Отменён',x:10,y:12,hidden:true,
    }});
    assert.equal(stale.status(),409);
    assert.equal((await actors(url)).length,4);
    console.log('concurrent prep, stale NPC rollback OK');
    const layout = await read(g);
    const all = await actors(url);
    const reveal = all.filter(t => t.hidden).map(t => ({id:t.id,expectedVersion:t.version}));
    assert.equal(reveal.length,2);
    reveal[1].expectedVersion++;
    const bad = await g.request.post(origin+'/api/campaigns/'+campaignId+'/initiative/start',{
      headers, data:{ sceneId:draft.id, studio:{revision:layout.revision,reveal},
        entries:all.map(t => ({tokenId:t.id,label:t.name,score:7})) },
    });
    assert.equal(bad.status(),409);
    assert.equal((await (await a.request.get(url+'/tokens')).json()).length,2);
    assert.deepEqual(await actors(url),all);
    const copy = await g.request.post(url+'/duplicate',{headers});
    assert.equal(copy.status(),201);
    const {scene} = await copy.json();
    const copied = origin+'/api/scenes/'+scene.id;
    const clone = (await (await g.request.get(copied+'/spatial')).json()).studio;
    assert.deepEqual(clone.props,layout.props);
    assert.deepEqual(clone.atmosphere,layout.atmosphere);
    assert.equal(clone.private.note,layout.private.note);
    const clonedActors = await actors(copied);
    assert.equal(clonedActors.length,all.length);
    for(const t of clonedActors){
      const src = all.find(o => o.name===t.name);
      assert.notEqual(src.id,t.id);
      assert.equal(clone.private.enemies.includes(t.id),layout.private.enemies.includes(src.id));
      assert.equal(clone.private.scores[t.id],layout.private.scores[src.id]);
    }
    assert.ok((await g.request.put(copied+'/archive',{headers,data:{expectedVersion:scene.version}})).ok());
    console.log('atomic reveal rollback and 3D copy OK');
    await click('Начать встречу');
    await expect(g.locator('.r7-turn > div button')).toHaveCount(4, { timeout: 8000 });
    await g.locator('.r7-turn > div button').filter({ hasText: 'Терновый' }).click();
    await shot(g, 'battle');
    await g.locator('.ws-card button').filter({ hasText: '−' }).first().click();
    await expect(a.locator('[data-look="ford:thorn"]')).toHaveAttribute('data-hp', '25');
    await g.locator('.ws-card button').filter({ hasText: '+' }).first().click();
    await expect(b.locator('[data-look="ford:thorn"]')).toHaveAttribute('data-hp', '26');
    const active = g.locator('.r7-turn > div button[aria-current=true]');
    const first = await active.innerText();
    await g.locator('.r7-advance').click();
    await expect(active).not.toHaveText(first);
    for (const p of [a, b]) await expect(p.locator('[data-ford-figures="4"]')).toHaveCount(1);
    if (race) {
      // Keep the outage active until fallback. Reconnect can supersede an in-flight read.
      const spatialRead = url + '/spatial';
      await a.route(spatialRead, route => route.fulfill({status:503,json:{error:'TEMPORARY'}}));
      await a.reload();
      await expect(a.locator('.spatial-switch [role="alert"]')).toBeVisible({timeout:15000});
      await expect(a.getByTestId('spatial-profile')).toHaveValue('classic');
      await expect(a.locator('.r7-turn > div button')).toHaveCount(4);
      await a.unroute(spatialRead);
      console.log('temporary 3D failure kept initiative in Classic');
    }
    await a.reload();
    await expect(a.locator('[data-ford-figures="4"]')).toHaveCount(1, { timeout: 16000 });
    await a.locator('.ws-open').click();
    await expect(a.locator('.r7-turn > div button')).toHaveCount(4);
    await shot(a, 'player');
    g.once('dialog', d => d.accept());
    await g.locator('.ws-next button').first().click();
    await expect(g.locator('.ws-next')).toHaveCount(0);
    completed = true;
    console.log('initiative and reload ok');
  } catch (error) {
    console.error('Scenario failed before cleanup:', error.message.slice(0,350));
    await shot(a,'player-error');
    throw error;
  } finally {
    await restore(completed);
  }

  assert.deepEqual(errors, []);
} catch (e) {
  if (g) await shot(g, 'error');
  throw e;
} finally {
  await browser.close();
}
