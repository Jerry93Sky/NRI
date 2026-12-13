// Run from the prototype directory after building, with the web workspace's Playwright installed.
import { createRequire } from 'node:module';
import { preview } from 'vite';
import assert from 'node:assert/strict';
const require = createRequire(new URL('../../apps/web/package.json', import.meta.url));
const { chromium } = require('@playwright/test');
const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
let browser;
try {
  browser = await chromium.launch({
    args: process.platform === 'win32' ? ['--enable-gpu', '--use-angle=d3d11'] : [],
  });
  const errors = [];
  for (const scenario of [interiors, author, bridge]) {
    const p = await browser.newPage({ viewport: { width: 1200, height: 750 }, reducedMotion: 'reduce' });
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 200));
    });
    await p.goto(server.resolvedUrls.local[0]);
    await p.locator('canvas').first().waitFor({ state: 'visible' });
    await scenario(
      p,
      (s) => p.getByRole('button', { name: s, exact: true }).click(),
      (n) => p.waitForTimeout(n),
    );
    assert.deepEqual(errors, []);
    await p.close();
    console.log(scenario.name, 'OK');
  }
} finally {
  await browser?.close();
  await server.close();
}
async function author(p, click, wait) {
  await click('Мастерская');
  await click('Новая карта');
  await click('Рельеф');
  for (let j = 0; j < 4; j++) await p.mouse.click(481, 367);
  await click('Деревня');
  await click('Дом');
  await p.mouse.click(480, 343);
  await click('Звонница');
  await p.mouse.click(731, 378);
  await wait(600);
  await click('Выбрать');
  await p.mouse.click(478, 291);
  await click('Размер 100%');
  await click('Отразить');
  await click('Копия');
  await p.mouse.click(759, 543);
  await wait(400);
  console.log(await p.locator('#toast').innerText());
  await click('Выбрать');
  await p.mouse.click(755, 491);
  await click('Перенести');
  await p.mouse.click(676, 525);
  await click('Убрать');
  await click('↶');
  await wait(400);
  const dl = p.waitForEvent('download');
  await click('Скачать');
  const f = await (await dl).path();
  const read = async (f) => JSON.parse(require('fs').readFileSync(f, 'utf8'));
  const source = await read(f);
  assert.equal(source.layers[1].filter((o) => o.kind === 'house' && o.flip && o.scale === 1.25).length, 2);
  await click('Новая карта');
  await p.locator('#file').setInputFiles(f);
  await wait(650);
  const dl2 = p.waitForEvent('download');
  await click('Скачать');
  const restored = await read(await (await dl2).path());
  require('node:assert/strict').deepEqual(restored, source);
}
async function bridge(p, click, wait) {
  await click('Мастерская');
  await click('Новая карта');
  await click('Земля');
  await click('Река');
  await click('Кисть ×1');
  const pos = (x, z, h = 0) => [
    600 + (1200 / 28) * ((x + 1.1) * Math.cos(0.48) - (z + 3.6) * Math.sin(0.48)),
    375 + (1200 / 28) * (0.624695 * ((x + 1.1) * Math.sin(0.48) + (z + 3.6) * Math.cos(0.48)) - 0.780869 * h),
  ];
  const place = (x, z, h = 0) => p.mouse.click(...pos(x, z, h));
  await p.mouse.move(...pos(0, -10));
  await p.mouse.down();
  await p.mouse.move(...pos(0, 4), { steps: 14 });
  await p.mouse.up();
  await click('Мост');
  await place(0, -3, -0.58);
  await click('Люди');
  await click('Мира');
  await place(-4, -3);
  await click('Деревня');
  await click('Звонница');
  await place(5, -5);
  const dl = p.waitForEvent('download');
  await click('Скачать');
  const f = await (await dl).path();
  const map = JSON.parse(require('fs').readFileSync(f, 'utf8')).layers[1];
  assert.equal(map.filter((o) => o.kind === 'bridge').length, 9);
  await click('Игра');
  await wait(550);
  await place(0, -3, 0.55);
  await p.waitForFunction(
    () => {
      const a = JSON.parse(localStorage.getItem('everdoor.ford.v3.run')).actors[0];
      return a.x === 0 && a.z === -3;
    },
    undefined,
    { timeout: 60000 },
  );
  console.log('on deck');
  await p.reload();
  await wait(1300);
  assert.deepEqual(
    await p.evaluate(() => JSON.parse(localStorage.getItem('everdoor.ford.v3.run')).actors[0]),
    { x: 0, z: -3 },
  );
  await p.locator('[data-id=bell]').click();
  await p.locator('footer').getByText('Звонница　1/3', { exact: true }).waitFor({ timeout: 60000 });
  await wait(700);
  console.log(await p.locator('footer').innerText());
}

async function interiors(p, click, wait) {
  const see = (s) => p.getByRole('button', { name: s, exact: true }).waitFor({ timeout: 30000 });
  const enter = async (i) => {
    await click('Войти…');
    await p.locator('[data-id=visit' + i + ']').click();
    await see('Выйти на улицу');
  };
  await enter(4);
  await click('Погасить камин');
  await see('Зажечь камин');
  await click('Открыть сундук');
  await see('Закрыть сундук');
  await p.reload();
  await see('Закрыть сундук');
  await see('Зажечь камин');
  await click('Мастерская');
  await click('Мебель');
  await click('Стул');
  await wait(600);
  await p.mouse.click(634, 477);
  await p.locator('[data-id=roomUndo]').click();
  await p.locator('[data-id=roomRedo]').click();
  await click('Сохранить интерьер');
  const download = async () => {
    const dl = p.waitForEvent('download');
    await click('Скачать');
    const f = await (await dl).path();
    const house = JSON.parse(require('fs').readFileSync(f, 'utf8')).layers[1].find((o) => o.fittings);
    assert.equal(house?.fittings.length, 14);
    assert.ok(house.fittings.some((o) => o.kind === 'chair' && o.x === 1 && o.z === 0));
    return f;
  };
  const file = await download();
  await click('Новая карта');
  await p.locator('#file').setInputFiles(file);
  await wait(800);
  await download();
  await click('Игра');
  await enter(0);
  await click('Ударить в колокол · 0/3');
  await see('Ударить в колокол · 1/3');
  await p.reload();
  await see('Ударить в колокол · 1/3');
  await click('Выйти на улицу');
  await see('Войти…');
}
