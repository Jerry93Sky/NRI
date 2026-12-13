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
  for (const scenario of ['bestiary', 'chapel']) {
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
        process.argv.includes('--capture') && p.screenshot({ path: 'screens/bestiary-' + name + '.png' });
    await p.goto(server.resolvedUrls.local[0]);
    await p.locator('#fordView').waitFor();
    await wait(850);
    const t = (id) => p.locator('[data-tac="' + id + '"]').click(),
      battle = async () => (await read()).tactics?.b;
    if (scenario === 'chapel') {
      p.setDefaultTimeout(45000);
      await click('visitList');
      await click('visit0');
      await click('exitRoom');
      await p.locator('[data-id=visitList]').waitFor();
      const before = (await read()).actors;
      await click('visitList');
      await click('visit4');
      await p.locator('[data-id=exitRoom]').waitFor();
      const after = (await read()).actors;
      assert.notDeepEqual(before[0], after[0]);
      assert.deepEqual(before[0], after[1]);
      console.log('chapel', before, after);
    } else {
      const book = (id) => p.locator('[data-book="' + id + '"]').click(),
        field = (k) => p.locator('[data-k="' + k + '"]').first();
      await click('tactics');
      await t('remove');
      const start = Date.now();
      await t('book');
      await shot('library');
      await book('new');
      await field('name').fill('Страж ольхи');
      await field('form').selectOption('yan');
      await field('max').fill('44');
      await book('plus');
      await p.locator('details [data-k=name]').fill('Хватка корней');
      await field('effect').selectOption('root');
      await field('dc').fill('50');
      await book('save');
      assert.equal(await field('dc').evaluate((e) => e.validity.valid), false);
      await field('dc').fill('17');
      await book('save');
      console.log('creation ms', Date.now() - start);
      await book('copy');
      await book('save');
      await book('delete');
      await book('undo');
      await p.locator('#bookQuery').fill('Хватка корней');
      assert.equal(await p.locator('#bookList button').count(), 2);
      await book('open-0');
      await book('add');
      await t('save');
      await p.reload();
      await wait(850);
      await click('tactics');
      await t('book');
      assert.equal(await field('name').inputValue(), 'Страж ольхи');
      await field('max').fill('48');
      await book('save');
      await book('close');
      await p.selectOption('#shelf', '0');
      assert.equal(await p.locator('[data-field=max]').inputValue(), '44');
      await p.evaluate(() => {
        let n = 0;
        crypto.getRandomValues = (a) => a.fill([1500000000, 1000000000, 3900000000][n++] ?? 2000000000);
      });
      await t('start');
      await t('power-0');
      await t('unit-1');
      await t('confirm');
      await wait(320);
      await shot('spell');
      await wait(1150);
      const cast = await battle();
      assert.equal(cast.units[1].states.root, 2);
      assert.equal(cast.units[0].spent[0], 1);
      await p.reload();
      await wait(900);
      assert.deepEqual(await battle(), cast);
      await t('end');
      assert.equal(await p.locator('[data-tac=walk]').isDisabled(), true);
      await p.evaluate(() => {
        crypto.getRandomValues = (a) => a.fill(3000000000);
      });
      await t('bolt');
      await t('unit-0');
      await t('confirm');
      await wait(1300);
      assert.match(await p.locator('.chronicle').innerText(), /d20 14 \+ 5 = 19/);
      assert.match(await p.locator('#rollResult').innerText(), /d20 14/);
      assert.equal(await p.locator('.health>div:visible').count(), 3);
      await shot('roll');
      await t('end');
      await t('end');
      await t('shot');
      await t('unit-2');
      await t('confirm');
      await wait(250);
      await shot('strike');
    }
    assert.deepEqual(errors, []);
    await p.close();
    console.log(scenario, 'passed');
  }
} finally {
  await b.close();
  server.httpServer.close();
}
