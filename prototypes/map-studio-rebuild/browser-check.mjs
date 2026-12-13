import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { camera, floorElevation } from './render.mjs';
import { materials, materialUrl } from './materials.mjs';
import { prototypeServer } from './serve.mjs';

const requireWeb = createRequire(new URL('../../apps/web/package.json', import.meta.url));
const { chromium, expect } = process.env.R6_PLAYWRIGHT_TEST ? requireWeb(process.env.R6_PLAYWRIGHT_TEST) : requireWeb('@playwright/test');
const server = prototypeServer().listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = `http://127.0.0.1:${server.address().port}/`;
const viewport = { width: 1366, height: 768 };
const evidence = resolve(process.env.R6_EVIDENCE_DIRECTORY || '.data/r6-evidence');
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch();
const results = { viewport, operator: 'Chromium / Playwright on a fresh isolated local origin', start: 'Blank drawing, one local document library', finish: 'Two floors, linked stairs, edited openings and materials, two projections, restored drawing and independent duplicate', clicks: 0, canvasClicks: 0, selectChanges: 0, textEdits: 0, keyboardShortcuts: 0, projectionChanges: 0, floorChanges: 0, reloads: 0, browserErrors: [], correctedErrors: [] };

try {
  const page = await browser.newPage({ viewport });
  page.on('pageerror', reason => results.browserErrors.push(String(reason)));
  const fullTextures = new Set();
  page.on('response', response => {
    const path = new URL(response.url()).pathname;
    if (/\/art\/materials\/[^/]+\.v\d+\.webp$/u.test(path) && response.ok()) fullTextures.add(path);
  });
  const drawing = page.locator('#map');
  const tools = page.getByRole('complementary', { name: 'Инструменты строительства' });
  const properties = page.getByRole('complementary', { name: 'Свойства чертежа' });
  const floors = page.locator('#floor-list');
  const feedback = page.getByRole('status');
  const control = (name, root = page) => root.getByRole('button', { name, exact: true });
  async function click(name, root = page) { await control(name, root).click(); results.clicks++; }
  async function choose(label, value) { await page.getByLabel(label, { exact: true }).selectOption(value); results.selectChanges++; }
  async function type(label, value) {
    const field = page.getByLabel(label, { exact: true });
    await field.fill(value);
    await field.press('Enter');
    results.textEdits++;
  }
  async function floor(name) { await click(name, floors); results.floorChanges++; }
  async function projection(name) { await click(name); results.projectionChanges++; }
  // Switching material views can replace the canvas between two assertions.
  // Wait for a measurable frame without accepting a blank or stale colour.
  async function drawingBounds() {
    let bounds;
    await expect.poll(async () => {
      bounds = await drawing.boundingBox();
      return Boolean(bounds && bounds.width > 0 && bounds.height > 0);
    }, { message: 'Map canvas should have a visible drawing area' }).toBe(true);
    return bounds;
  }
  async function boardPoint(x, y, view = 'top', level = 0) {
    const bounds = await drawingBounds();
    const point = camera(bounds.width, bounds.height, view).project({ x, y }, floorElevation(level));
    await page.mouse.click(bounds.x + point.x, bounds.y + point.y);
    results.canvasClicks++;
  }
  async function screenshot(name, fullPage = false) { await page.screenshot({ path: resolve(evidence, `${name}.png`), animations: 'disabled', fullPage }); }
  async function canvasColor(x, y, view = 'top') {
    const bounds = await drawingBounds();
    const point = camera(bounds.width, bounds.height, view).project({ x, y });
    return drawing.evaluate((canvas, { x, y }) => {
      const ratio = canvas.width / canvas.getBoundingClientRect().width;
      const data = canvas.getContext('2d').getImageData(Math.round(x * ratio) - 3, Math.round(y * ratio) - 3, 7, 7).data;
      const mean = [0, 0, 0];
      for (let i = 0; i < data.length; i += 4) {
        for (let n = 0; n < mean.length; n++) mean[n] += data[i + n] / 49;
      }
      return mean.map(Math.round);
    }, point);
  }

  await page.goto(origin);
  await expect(page.getByRole('heading', { name: 'Таверна «Северный фонарь»' })).toBeVisible();
  await control('2 этаж', floors).click();
  await control('2.5D').click();
  await control('Крыша', tools).click();
  await expect(page.locator('#map-description')).toHaveText(/С крышей/u);
  await screenshot('example-tavern-dimetric');
  const started = performance.now();
  await click('Новый чертёж');
  await type('Название', 'Двухэтажная таверна');
  await expect(control('Добавить этаж')).toBeDisabled();

  await boardPoint(4, 3); await boardPoint(20, 3); await boardPoint(20, 13); await boardPoint(4, 13);
  await click('Замкнуть контур');
  await expect(control('1 этаж', floors)).toHaveAttribute('aria-pressed', 'true');
  await expect(feedback).toHaveText(/фундамент/iu);

  await click('Комната', tools);
  await boardPoint(6, 5); await boardPoint(21, 11);
  await expect(feedback).toHaveText(/внутри контура/u);
  results.correctedErrors.push('An outside corner was rejected. The valid anchor was reused.');
  await boardPoint(12, 11);
  await expect(control('Комната 1', properties)).toBeVisible();
  await type('Название комнаты', 'Общий зал');

  await click('Дверь', tools); await boardPoint(9, 13);
  await click('Окно', tools); await boardPoint(12, 3);
  await expect(control('Дверь', properties)).toBeVisible();
  await expect(control('Окно', properties)).toBeVisible();
  await screenshot('construction-top-down');

  await click('Добавить этаж');
  await expect(control('2 этаж', floors)).toHaveAttribute('aria-pressed', 'true');
  await expect(control('Окно', properties)).toHaveCount(0);
  await click('Комната', tools);
  await boardPoint(7, 5); await boardPoint(17, 9);
  await type('Название комнаты', 'Гостевые покои');
  await click('Лестница', tools);
  await choose('Куда ведёт лестница', { label: '1 этаж' });
  await boardPoint(15, 11);
  await expect(properties.getByText('2 этаж → 1 этаж', { exact: true })).toBeVisible();
  await click('Перейти на 1 этаж', properties);
  results.floorChanges++;
  await expect(control('Лестница', properties)).toBeVisible();

  await click('Крыша', tools);
  await choose('Форма крыши', 'gable');
  await expect(control('2 этаж', floors)).toHaveAttribute('aria-pressed', 'true');
  await choose('Материал крыши', 'slate');
  await expect(page.getByLabel('Форма крыши')).toHaveValue('gable');
  await screenshot('roof-top-down');
  await projection('2.5D');
  await screenshot('roof-dimetric');
  await click('Скрыть крышу', properties);
  await expect(page.locator('#map-description')).toHaveText(/Диметрия · Интерьер/u);
  await screenshot('upper-dimetric-cutaway');

  await floor('1 этаж');
  await choose('Материал пола', 'tiles');
  await boardPoint(9, 9, 'dimetric');
  await expect(page.getByLabel('Название комнаты')).toHaveValue('Общий зал');
  await click('Удалить выбранное', properties);
  await expect(control('Общий зал', properties)).toHaveCount(0);
  await click('Отменить');
  await expect(control('Общий зал', properties)).toBeVisible();
  await click('Повторить');
  await expect(control('Общий зал', properties)).toHaveCount(0);
  await page.keyboard.press('Control+z');
  results.keyboardShortcuts++;
  await expect(control('Общий зал', properties)).toBeVisible();
  await click('Сохранить');
  await expect(feedback).toHaveText('Чертёж сохранён в этом браузере.');
  await page.reload();
  results.reloads++;
  await expect(page.getByRole('heading', { name: 'Двухэтажная таверна' })).toBeVisible();
  await expect(page.getByLabel('Материал пола')).toHaveValue('tiles');
  await click('Крыша', tools);
  await expect(page.getByLabel('Материал крыши')).toHaveValue('slate');
  await click('Создать копию');
  await expect(page.getByRole('heading', { name: 'Двухэтажная таверна · копия' })).toBeVisible();
  await floor('2 этаж');
  await expect(control('Лестница', properties)).toBeVisible();
  await choose('Сохранённые чертежи', { label: 'Двухэтажная таверна' });
  await expect(page.getByRole('heading', { name: 'Двухэтажная таверна' })).toBeVisible();
  results.elapsedMs = Math.round(performance.now() - started);

  const materialStart = performance.now();
  const counted = ['clicks', 'canvasClicks', 'selectChanges', 'projectionChanges', 'floorChanges', 'reloads'];
  const countStart = Object.fromEntries(counted.map(key => [key, results[key]]));
  await click('Материалы');
  const library = page.getByRole('region', { name: 'Библиотека материалов' });
  await expect(library.getByRole('article')).toHaveCount(materials.length);
  const water = library.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Вода лесного пруда' }) });
  expect(fullTextures.has('/art/materials/spring-water.v1.webp')).toBe(false);
  await screenshot('materials-catalog');
  await click('На карту', water);
  await expect(page.getByLabel('Поверхность карты')).toHaveValue('spring-water@1');
  await expect.poll(async () => { const [red, green] = await canvasColor(2.2, 1.8); return green - red; }).toBeGreaterThan(25);
  await projection('2.5D');
  await expect.poll(async () => { const [red, green] = await canvasColor(2.2, 1.8, 'dimetric'); return green - red; }).toBeGreaterThan(25);
  await projection('2D');

  const unavailable = '**/packed-earth.v1.webp';
  await page.route(unavailable, route => route.fulfill({ status: 503 }));
  await choose('Поверхность карты', 'packed-earth@1');
  await expect(feedback).toHaveText(/пока недоступен/u);
  await expect(page.getByLabel('Поверхность карты')).toHaveValue('packed-earth@1');
  await page.unroute(unavailable);
  await click('Повторить загрузку материалов');
  await expect.poll(async () => { const [red, green] = await canvasColor(2.2, 1.8); return red - green; }).toBeGreaterThan(20);
  await click('Отменить');
  await expect(page.getByLabel('Поверхность карты')).toHaveValue('spring-water@1');
  await click('Повторить');
  await expect(page.getByLabel('Поверхность карты')).toHaveValue('packed-earth@1');

  await choose('Материал пола', 'oak-planks@1');
  await boardPoint(9, 9);
  await choose('Материал комнаты', 'limestone-paving@1');
  await expect(page.getByLabel('Материал пола')).toHaveValue('oak-planks@1');
  await expect.poll(async () => {
    const [floorRed, floorGreen] = await canvasColor(13.9, 9.2);
    const [roomRed, roomGreen] = await canvasColor(9, 8);
    return (floorRed - floorGreen) - (roomRed - roomGreen);
  }).toBeGreaterThan(14);
  await screenshot('textured-floor-top');
  await projection('2.5D');
  await expect.poll(async () => {
    const [floorRed, floorGreen] = await canvasColor(13.9, 9.2, 'dimetric');
    const [roomRed, roomGreen] = await canvasColor(9, 8, 'dimetric');
    return (floorRed - floorGreen) - (roomRed - roomGreen);
  }).toBeGreaterThan(14);
  await screenshot('textured-floor-dimetric');
  await floor('2 этаж');
  await expect(page.getByLabel('Материал пола')).not.toHaveValue('oak-planks@1');
  await click('Крыша', tools);
  await choose('Материал крыши', 'weathered-slate@1');
  await expect.poll(() => fullTextures.has('/art/materials/weathered-slate.v1.webp')).toBe(true);
  await screenshot('textured-roof-dimetric');
  await click('Сохранить');
  await page.reload();
  results.reloads++;
  await expect(page.getByLabel('Поверхность карты')).toHaveValue('packed-earth@1');
  await expect(page.getByLabel('Материал пола')).toHaveValue('oak-planks@1');
  await boardPoint(9, 9);
  await expect(page.getByLabel('Материал комнаты')).toHaveValue('limestone-paving@1');
  await click('Крыша', tools);
  await expect(page.getByLabel('Материал крыши')).toHaveValue('weathered-slate@1');
  await click('Создать копию');
  await choose('Поверхность карты', 'meadow-grass@1');
  await choose('Сохранённые чертежи', { label: 'Двухэтажная таверна' });
  await expect(page.getByLabel('Поверхность карты')).toHaveValue('packed-earth@1');

  await projection('2D');
  await floor('1 этаж');
  await choose('Поверхность карты', 'river-shingle@1');
  await choose('Материал пола', 'terracotta-tiles@1');
  await click('Крыша', tools);
  await choose('Материал крыши', 'clay-roof@1');
  for (const id of ['river-shingle', 'terracotta-tiles', 'clay-roof'])
    await expect.poll(() => fullTextures.has('/art/materials/' + id + '.v1.webp')).toBe(true);
  await click('Выбор', tools);
  await screenshot('expanded-palette-top');
  await projection('2.5D');
  await floor('2 этаж');
  await click('Крыша', tools);
  await expect(page.getByLabel('Материал крыши')).toHaveValue('clay-roof@1');
  await screenshot('expanded-palette-roof');
  await click('Сохранить');
  await page.reload();
  results.reloads++;
  await expect(page.getByLabel('Поверхность карты')).toHaveValue('river-shingle@1');
  await expect(page.getByLabel('Материал пола')).toHaveValue('terracotta-tiles@1');
  await click('Крыша', tools);
  await expect(page.getByLabel('Материал крыши')).toHaveValue('clay-roof@1');

  const files = materials.flatMap(material => [material, material.thumbnail]);
  const sizes = await page.evaluate(async files => Promise.all(files.map(async file => {
    const image = new Image();
    image.src = file;
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  })), files.map(file => materialUrl(file.file)));
  expect(sizes).toEqual(files.map(file => file.resolution));
  expect((await page.request.get(new URL('art/materials/unknown.v1.webp', origin).href)).status()).toBe(404);
  expect((await page.request.get(new URL('art/materials/PROMPTS.md', origin).href)).status()).toBe(404);
  expect((await page.request.head(new URL('art/materials/spring-water.v1.webp', origin).href)).headers()['cache-control']).toContain('immutable');
  results.materialWorkflow = {
    ...Object.fromEntries(counted.map(key => [key, results[key] - countStart[key]])),
    elapsedMs: Math.round(performance.now() - materialStart), decodedTextures: materials.length, decodedThumbnails: materials.length,
    canvasProjections: ['2D', '2.5D'], temporarySourceError: 503, recovered: true, independentCopy: true,
    addedMaterials: ['river-shingle@1', 'terracotta-tiles@1', 'clay-roof@1'],
  };
  // Keep the original route counters comparable with the previous prototype.
  Object.assign(results, countStart);

  await control('Художественные эталоны').click();
  const gallery = page.getByRole('region', { name: 'Художественные эталоны' });
  await expect(gallery.getByRole('article')).toHaveCount(5);
  if (process.env.R6_CHECK_ART === '1') {
    for (const art of await gallery.locator('img').all()) {
      await art.scrollIntoViewIfNeeded();
      await expect.poll(() => art.evaluate(img => img.naturalWidth)).toBeGreaterThan(1000);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await screenshot('gallery', true);
    results.decodedArtwork = 5;
  }
  await control('Строительство').click();
  await page.setViewportSize({ width: 960, height: 700 });
  await expect(drawing).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(960);
  await screenshot('compact-viewport');
  expect(results.browserErrors).toEqual([]);
  const report = `${JSON.stringify(results, null, 2)}\n`;
  await writeFile(resolve(evidence, 'browser-results.json'), report);
  console.log(report);
} finally {
  await browser.close();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
