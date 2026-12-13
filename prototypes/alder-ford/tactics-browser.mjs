// Run after npm run build. Only isolated Playwright contexts use deterministic rolls.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { preview } from 'vite';
const { chromium } = createRequire(new URL('../../apps/web/package.json', import.meta.url))(
  '@playwright/test',
);
const server = await preview({ preview: { port: 0, host: '127.0.0.1', open: false } });
const b = await chromium.launch({
  args: process.platform === 'win32' ? ['--enable-gpu', '--use-angle=d3d11'] : [],
});
const errors = [];
try {
  for (const scenario of ['master', 'reaction']) {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
    p.setDefaultTimeout(16000);
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(-300));
    });
    const wait = (n) => p.waitForTimeout(n),
      click = (id) => p.locator('[data-id="' + id + '"]').click(),
      read = () => p.evaluate(() => JSON.parse(localStorage.getItem('everdoor.ford.v3.run'))),
      shot = async (name) =>
        process.argv.includes('--capture') && p.screenshot({ path: 'screens/tactics-' + name + '.png' });
    await p.goto(server.resolvedUrls.local[0]);
    await p.locator('#fordView').waitFor();
    await wait(850);
    const t = (id) => p.locator('[data-tac="' + id + '"]').click(),
      battle = async () => (await read()).tactics?.b;
    await click('tactics');
    await wait(600);
    if (scenario === 'master') {
      await t('add-yan');
      await p.locator('[data-field=name]').fill('Страж моста');
      await p.mouse.click(951, 435);
      await t('save');
      await t('copy');
      assert.equal(await p.locator('#shelf option').count(), 3);
      await t('delete');
      assert.equal(await p.locator('#shelf option').count(), 2);
      await t('undo');
      assert.equal(await p.locator('#shelf option').count(), 3);
      await t('close');
      await click('tactics');
      await p.selectOption('#shelf', '0');
      await wait(600);
      await wait(450);
      await shot('prep');
      await p.evaluate(() => {
        let n = 0;
        crypto.getRandomValues = (a) =>
          a.fill([3900000000, 2700000000, 2200000000, 1300000000][n++] ?? 2000000000);
      });
      await t('start');
      await wait(500);
      console.log((await battle())?.units.map((o) => [o.name, o.init, o.x, o.z]));
      await t('hands');
      await t('unit-2');
      await shot('cone');
      await t('cancel');
      await t('shatter');
      await t('unit-1');
      assert.match(await p.locator('.intent').innerText(), /⚠/);
      await t('cancel');
      await t('shatter');
      await t('unit-2');
      await wait(420);
      await shot('aim');
      await t('confirm');
      await wait(330);
      await shot('cast');
      await wait(1000);
      const cast = await battle();
      assert.deepEqual(
        cast.units.map((u) => u.hp),
        [20, 28, 0, 4],
      );
      assert.deepEqual(cast.units[0].slots, [4, 1]);
      await p.reload();
      await wait(1000);
      await shot('restore');
      assert.deepEqual(await battle(), cast);
      await t('end');
      await wait(650);
      await t('surge');
      await t('dodge');
      await wait(930);
      await t('end');
      await wait(700);
      assert.equal((await battle()).turn, 3);
      await shot('gm');
      await p.evaluate(() => {
        crypto.getRandomValues = (a) => a.fill(0);
      });
      await t('shot');
      await t('unit-0');
      await t('confirm');
      await wait(790);
      assert.match((await battle()).log.at(-1), /Страж моста → Мира/);
    } else {
      await t('place');
      await p.mouse.click(787, 430);
      await p.evaluate(() => {
        let n = 0;
        crypto.getRandomValues = (a) => a.fill([3900000000, 2700000000, 2200000000][n++] ?? 2000000000);
      });
      await t('start');
      await wait(640);
      console.log((await battle()).units.map((o) => [o.name, o.x, o.z]));
      await p.mouse.click(650, 452);
      await t('confirm');
      await wait(800);
      await shot('reaction');
      const before = await battle();
      console.log(before.pending);
      assert.ok(before.pending);
      await p.reload();
      await p.locator('[data-tac=react]').waitFor();
      assert.deepEqual((await battle()).pending, before.pending);
      await p.evaluate(() => {
        crypto.getRandomValues = (a) => a.fill(2000000000);
      });
      await t('react');
      await p.locator('[data-tac=shield]').waitFor();
      await wait(850);
      await shot('shield');
      await p.reload();
      await p.locator('[data-tac=shield]').waitFor();
      await t('shield');
      await wait(1850);
      const after = await battle();
      console.log(after.move, after.log);
      assert.equal(after.units[2].reaction, false);
      assert.equal(after.move, 25);
      assert.equal(after.units[0].slots[0], 3);
      assert.equal(after.units[0].hp, 20);
      await t('stop');
      await t('close');
      await p.locator('#fordView').waitFor();
      console.log('reaction OK');
    }
    assert.deepEqual(errors, []);
    await p.close();
    console.log(scenario, 'passed');
  }
} finally {
  await b.close();
  server.httpServer.close();
}
