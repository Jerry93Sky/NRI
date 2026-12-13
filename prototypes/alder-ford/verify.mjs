// Run from the prototype directory after building, with the web workspace's Playwright installed.
import { createRequire } from 'node:module';
import { createServer, preview } from 'vite';
import assert from 'node:assert/strict';
const require = createRequire(new URL('../../apps/web/package.json', import.meta.url));
const { chromium } = require('@playwright/test');
const source = await createServer({ server: { middlewareMode: true, hmr: false } });
try {
  const { foundation } = await source.ssrLoadModule('/world.ts');
  const { metre } = await source.ssrLoadModule('/units.ts');
  const { skiff } = await source.ssrLoadModule('/skiff.ts');
  const { Box3, Vector3, Matrix4 } = await import('three');
  for (const flip of [true, false]) {
    const craft = skiff({ kind: 'boat', x: 3, z: 6, flip });
    assert.equal(craft.scale.x, metre);
    craft.rotation.y = 0;
    const size = new Box3().setFromObject(craft).getSize(new Vector3()).divideScalar(metre);
    assert.ok(size.z >= 2.95 && size.z < 3.05 && size.x > 1 && size.x < 1.2);
    const wood = craft.children[0],
      matrix = new Matrix4();
    const ends = [];
    for (let i = 0; i < wood.count; i++) {
      wood.getMatrixAt(i, matrix);
      if (Math.abs(matrix.elements[13] - 0.3495) > 1e-5) continue;
      for (const z of [-0.5, 0.5]) ends.push(new Vector3(0, 0, z).applyMatrix4(matrix));
    }
    const length = Math.max(...ends.flatMap((a) => ends.map((b) => a.distanceTo(b))));
    assert.ok(Math.abs(length - 1.5) < 0.001);
    if (!flip)
      console.log(
        'skiff metres',
        size.toArray().map((n) => n.toFixed(2)),
        length.toFixed(2),
      );
  }
  const { groundMap } = await source.ssrLoadModule('/world.ts');
  for (const horizontal of [true, false]) {
    const water = [];
    for (const x of [0, 1])
      for (const z of [-1, 0, 1]) water.push({ kind: 'water', x: horizontal ? z : x, z: horizontal ? x : z });
    const craft = skiff({ kind: 'boat', x: 0, z: 0 }, groundMap(water));
    const box = new Box3().setFromObject(craft);
    assert.ok((horizontal ? box.min.z : box.min.x) > 0.5, 'keel crosses the shoreline');
  }
  const { bounds, validatePlan, plans, interiorMap } = await source.ssrLoadModule('/interior.ts');
  const { parse, apply } = await source.ssrLoadModule('/editor.ts');
  for (const bad of [{ pitch: -1 }, { canopy: 3 }, { garden: '1' }, { kind: 'lamp', pitch: 1 }])
    assert.throws(() => parse(JSON.stringify([{ x: 0, z: 0, side: false, kind: 'house', ...bad }])));
  const long = { x: 0, z: 0, kind: 'house', side: false, bays: [0, 3] };
  assert.equal(apply([long], { ...long, x: 3 }, false).length, 2);
  assert.throws(() => apply([long], { ...long, x: 2, z: 4 }, false), /Слишком близко/);
  const { outline } = await source.ssrLoadModule('/outline.ts');
  const poly = (...points) => points.map(([x, z]) => ({ x, z }));
  const box = poly([0, 0], [4, 0], [4, 4], [0, 4]);
  assert.throws(() => outline([], poly([0, 0], [4, 4], [4, 0], [0, 4]), false), /пересекает/);
  for (const kind of ['house', 'water', 'bridge', 'oak', 'wood'])
    assert.throws(() => outline([{ x: 1, z: 1, kind, side: false }], box, false));
  const stone = outline([], box, true);
  assert.ok(stone.some((o) => o.kind === 'wall' && o.stone));
  assert.equal(parse(JSON.stringify(stone)).length, stone.length);
  let checked = 0;
  for (const kind of ['house', 'chapel'])
    for (const scale of [0.75, 1, 1.25, 1.5])
      for (let w = 0; w < 4; w++)
        for (let d = 0; d < 4; d++) {
          const h = { x: 0, z: 0, kind, side: false, bays: [w, d], scale };
          const b = bounds(h);
          validatePlan(h);
          const pad = foundation(h);
          assert.ok(Math.abs(2 * pad.w - b.width * metre) < 1e-8);
          assert.ok(Math.abs(2 * pad.d - b.depth * metre) < 1e-8);
          assert.equal(
            interiorMap(h, plans(h)[0], 0).filter((o) => ['paving', 'wood'].includes(o.kind)).length,
            b.width * b.depth,
          );
          checked++;
        }
  console.log(checked, 'layouts OK');
} finally {
  await source.close();
}
const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
let browser;
try {
  browser = await chromium.launch({
    args: process.platform === 'win32' ? ['--enable-gpu', '--use-angle=d3d11'] : [],
  });
  const errors = [];
  for (const scenario of [ford, polygon, solo, layouts, interiors, author, bridge]) {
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
async function ford(p, click, wait) {
  const read = () => p.evaluate(() => JSON.parse(localStorage.getItem('everdoor.ford.v3.run')));
  const start = await read();
  for (const name of ['Мира', 'Ян']) {
    await click(name);
    await p.locator('#plus').click();
    await p.locator('#rot').click();
    await wait(300);
    await click('У переправы');
  }
  await p.selectOption('#sun', 'Закат');
  await p.reload();
  await p.locator('#fordView').waitFor();
  assert.equal((await read()).dusk, true);
  assert.deepEqual((await read()).actors, start.actors);
  await click('К двери');
  await p.getByRole('button', { name: 'Закрыть дверь', exact: true }).waitFor();
  await click('Закрыть дверь');
  await p.getByRole('button', { name: 'К двери', exact: true }).waitFor();
}
async function polygon(p, click, wait) {
  const read = () => p.evaluate(() => JSON.parse(localStorage.getItem('everdoor.ford.v3')).layers[1]);
  await click('Мастерская');
  await click('Новая карта');
  await click('Стены');
  await click('Контур');
  await wait(550);
  const mark = ([x, z]) =>
    p.mouse.click(
      600 + (1200 / 28) * ((x + 0.6) * Math.cos(0.48) - (z + 3.1) * Math.sin(0.48)),
      375 + (1200 / 28) * 0.624695 * ((x + 0.6) * Math.sin(0.48) + (z + 3.1) * Math.cos(0.48)),
    );
  const vertices = [
    [-6, -7],
    [4, -7],
    [4, -4],
    [-1, -4],
    [-1, 1],
    [-6, 1],
  ];
  for (const v of vertices) await mark(v);
  await click('Убрать угол');
  await mark(vertices[5]);
  await click('Построить · 6');
  const built = await read();
  assert.equal(built.filter((o) => o.kind === 'wood').length, 55);
  assert.equal(built.filter((o) => o.kind === 'door').length, 1);
  assert.ok(built.some((o) => o.kind === 'window'));
  assert.ok(!built.some((o) => o.kind === 'wood' && o.x === 2 && o.z === 0));
  await click('↶');
  assert.equal((await read()).length, 0);
  await click('↷');
  assert.deepEqual(await read(), built);
  await p.reload();
  await wait(700);
  assert.deepEqual(await read(), built);
  await click('Мастерская');
  await click('Люди');
  await click('Мира');
  await wait(550);
  await mark([-3.5, 3.5]);
  await click('Игра');
  await click('К двери');
  await p.getByRole('button', { name: 'Закрыть дверь', exact: true }).waitFor();
  await p.reload();
  await p.getByRole('button', { name: 'Закрыть дверь', exact: true }).waitFor();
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
  await click('Крыша · обычная');
  await click('Навес · нет');
  await click('Навес · винный');
  await click('Сад · нет');
  await click('Ширина 9');
  await click('Глубина 8');
  await click('Интерьер');
  assert.match(await p.locator('#levels').innerText(), /11 × 10/);
  await click('Отмена');
  await wait(350);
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
  assert.equal(
    source.layers[1].filter(
      (o) =>
        o.kind === 'house' && o.flip && o.scale === 1.25 && o.pitch === 2 && o.canopy === 2 && o.garden === 1,
    ).length,
    2,
  );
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
  await p.mouse.click(645, 453);
  await p.locator('[data-id=roomUndo]').click();
  await p.locator('[data-id=roomRedo]').click();
  await click('Сохранить интерьер');
  const download = async () => {
    const dl = p.waitForEvent('download');
    await click('Скачать');
    const f = await (await dl).path();
    const house = JSON.parse(require('fs').readFileSync(f, 'utf8')).layers[1].find(
      (o) => o.fittings && !o.upper?.length,
    );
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

async function layouts(p, click, wait) {
  const see = async (s) => p.getByRole('button', { name: s, exact: true }).waitFor({ timeout: 30000 });
  const enter = async (i) => {
    await click('Войти…');
    await p.locator('[data-id=visit' + i + ']').click();
    await see('Выйти на улицу');
  };
  const run = () => p.evaluate(() => JSON.parse(localStorage.getItem('everdoor.ford.v3.run')));
  await enter(1);
  await click('Ян');
  await click('Открыть сундук');
  await p.locator('#toast').filter({ hasText: 'Проход закрыт' }).waitFor();
  await click('Открыть дверь 1');
  await see('Закрыть дверь 1');
  await click('Открыть сундук');
  await see('Закрыть сундук');
  await click('↑ Подняться');
  await see('↓ Спуститься');
  const before = await run();
  assert.equal(before.visit.storey, 1);
  assert.notDeepEqual(before.visit.positions[0], before.visit.positions[1]);
  await p.reload();
  await see('↓ Спуститься');
  await see('Ян');
  await see('Мира');
  assert.deepEqual((await run()).visit, before.visit);
  await click('↓ Спуститься');
  await see('Закрыть сундук');
  await see('Закрыть дверь 1');
  await click('Выйти на улицу');
  await see('Войти…');
  const [a, b] = (await run()).actors;
  assert.equal(Math.abs(a.x - b.x) + Math.abs(a.z - b.z), 1);
  await enter(4);
  await click('Мастерская');
  await wait(700);
  const xy = (x, z, h = 0) => {
    const u = 1200 / (1.6 * (8 * 0.62 + 9 * 0.29 + 3.45));
    return [
      600 + u * ((x - 0.5) * Math.cos(0.42) - z * Math.sin(0.42)),
      375 + u * (0.624695 * ((x - 0.5) * Math.sin(0.42) + z * Math.cos(0.42)) + 0.780869 * (0.79 - h)),
    ];
  };

  await click('＋ Этаж · лестница');
  await p.mouse.click(...xy(-3.5, -0.5));
  await click('Планировка');
  await p.mouse.move(...xy(2, -3.6));
  await p.mouse.down();
  await p.mouse.move(...xy(2, 3.54), { steps: 8 });
  await p.mouse.up();
  await click('Сохранить интерьер');
  assert.match(await p.locator('#toast').innerText(), /отрезанная комната/);
  await click('Дверь');
  await p.mouse.click(...xy(2, 0.5, 0.28));
  await click('＋ Этаж · лестница');
  await p.mouse.click(...xy(1.5, -1.5));
  await click('Убрать этаж');
  await p.locator('[data-id=roomUndo]').click();
  await see('Этаж 3');
  await click('Сохранить интерьер');
  const dl = p.waitForEvent('download');
  await click('Скачать');
  const f = await (await dl).path();
  const saved = JSON.parse(require('fs').readFileSync(f, 'utf8')).layers[1].find(
    (o) => o.upper?.length === 2,
  );
  assert.equal(saved.upper[0].filter((o) => o.kind === 'door').length, 1);
  await click('Новая карта');
  await p.locator('#file').setInputFiles(f);
  await wait(800);
  await click('Игра');
  await enter(4);
  await click('↑ Подняться');
  await see('Открыть дверь 1');
  await click('↑ Подняться');
  await p.locator('#levels').filter({ hasText: 'Этаж 3 / 3' }).waitFor();
  await p.reload();
  await see('↓ Спуститься');
  assert.equal((await run()).visit.storey, 2);
}

async function solo(p, click, wait) {
  const run = () => p.evaluate(() => JSON.parse(localStorage.getItem('everdoor.ford.v3.run')));
  const before = await run();
  await click('Войти…');
  await click('Вся группа');
  await p.locator('[data-id=visit3]').click();
  const exit = p.locator('[data-id=exitRoom]');
  await exit.waitFor();
  assert.equal((await run()).visit.solo, true);
  await p.reload();
  await exit.waitFor();
  assert.equal(await p.locator('#party button').count(), 1);
  await p.locator('#rot').click();
  await wait(300);
  await click('Выйти на улицу');
  await p.locator('[data-id=visitList]').waitFor();
  assert.deepEqual((await run()).actors[1], before.actors[1]);
  assert.equal(await p.locator('#party button').count(), 2);
}
