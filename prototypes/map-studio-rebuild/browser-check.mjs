import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { camera, floorElevation } from './render.mjs';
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
  async function boardPoint(x, y, view = 'top', level = 0) {
    const bounds = await drawing.boundingBox();
    const point = camera(bounds.width, bounds.height, view).project({ x, y }, floorElevation(level));
    await page.mouse.click(bounds.x + point.x, bounds.y + point.y);
    results.canvasClicks++;
  }
  async function screenshot(name, fullPage = false) { await page.screenshot({ path: resolve(evidence, `${name}.png`), animations: 'disabled', fullPage }); }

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
