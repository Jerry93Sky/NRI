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
  for (const scenario of ['stage']) {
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
        process.argv.includes('--capture') && p.screenshot({ path: 'screens/stage-' + name + '.png' });
    await p.goto(server.resolvedUrls.local[0]);
    await p.locator('#fordView').waitFor();
    await wait(850);
    const t = (id) => p.locator('[data-tac="' + id + '"]').click(),
      battle = async () => (await read()).tactics?.b;

    await click('tactics');
    await wait(700);
    await p.locator('[data-field=damage]').fill('10');
    await p.locator('[data-field=max]').fill('40');
    await t('place');
    await p.mouse.click(787, 430);
    await p.evaluate(() => {
      let n = 0;
      crypto.getRandomValues = (a) => a.fill([3000000000, 1500000000][n++] ?? 4250000000);
    });
    await t('start');
    await wait(780);
    const separation = () =>
      p
        .locator('.health>div:visible')
        .evaluateAll((nodes) =>
          Math.abs(nodes[0].getBoundingClientRect().x - nodes[1].getBoundingClientRect().x),
        );
    const baseline = await separation();
    const apply = async (action, target) => {
      await t(action);
      await t('unit-' + target);
      await t('confirm');
    };
    assert.equal((await battle()).units[0].form, 'wolf');
    await apply('attack', 1);
    await wait(455);
    const close = await separation();
    console.log('camera px', baseline, close);
    await shot('pounce');
    assert.ok(close > baseline * 1.6);
    await t('accept');
    await wait(790);
    await shot('fall');
    await wait(600);
    const dropped = await battle();
    assert.equal(dropped.units[1].hp, 0);
    assert.ok(dropped.units[1].prone);
    await p.reload();
    await wait(1100);
    assert.deepEqual(await battle(), dropped);
    await shot('down');
    await p.evaluate(() => {
      crypto.getRandomValues = (a) => a.fill(4250000000);
    });
    await t('end');
    await t('stand');
    await wait(750);
    assert.equal((await battle()).units[1].hp, 1);
    assert.equal((await battle()).units[1].prone, false);
    await p.evaluate(() => {
      crypto.getRandomValues = (a) => a.fill(1000000000);
    });
    await apply('power-3', 1);
    await apply('power-1', 0);
    await wait(590);
    await shot('burn');
    await wait(1000);
    assert.equal((await battle()).units[0].states.burn, 2);
    assert.ok((await battle()).units[1].states.ward);
    await p.locator('#cinema').click();
    assert.equal(await p.locator('#cinema').getAttribute('aria-pressed'), 'false');
    const fixed = await separation();
    await t('end');
    await t('end');
    await apply('attack', 1);
    await wait(500);
    assert.ok(Math.abs((await separation()) - fixed) < 3);
    await wait(910);
    await t('stop');
    await t('close');
    await p.locator('#fordView').waitFor();
    assert.equal(await p.locator('.health>div:visible').count(), 0);
    assert.deepEqual(errors, []);
    await p.close();
    console.log(scenario, 'passed');
  }
} finally {
  await b.close();
  server.httpServer.close();
}
