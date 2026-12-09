import { expect, test } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

test('Map Studio keeps the canvas and authoring controls usable in both languages', async ({ browser, page, baseURL }, info) => {
  test.setTimeout(110_000);
  const title = 'R6.2 responsive workshop';
  const registration = await page.request.post('/api/auth/register', {
    data: { displayName: 'Map Workshop', email: crypto.randomUUID() + '@example.test', password: crypto.randomUUID() },
  });
  expect(registration.status()).toBe(201);
  await page.goto('/#maps');
  await page.getByRole('button', { name: 'New map', exact: true }).click();
  await page.getByLabel('Map name', { exact: true }).fill(title);
  await page.getByRole('button', { name: 'Create map', exact: true }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  const url = page.url();
  const storageState = await page.context().storageState();
  const observations = [];

  for (const [width, height] of [[1280,720],[1366,768],[1920,1080],[2560,1440]] as const) {
    for (const zoom of [1, 1.25]) {
      const context = await browser.newContext({ baseURL: baseURL!, storageState, viewport: {
        width: Math.floor(width / zoom), height: Math.floor(height / zoom),
      }, deviceScaleFactor: zoom });
      try {
        const view = await context.newPage();
        await view.goto(url);
        for (const language of ['EN','RU']) {
          const tr = (en: string, ru: string) => language === 'RU' ? ru : en;
          await view.getByRole('button', { name: language, exact: true }).click();
          const canvas = view.getByTestId('map-studio-canvas');
          const tools = view.getByRole('navigation', { name: tr('Map tools', 'Инструменты карты') });
          await expect(tools).toBeVisible();
          await expect(tools.getByRole('button', { name: tr('Road', 'Дорога'), exact: true })).toBeVisible();
          await expect(view.getByRole('searchbox', { name: tr('Find media', 'Найти ресурс') })).toBeVisible();
          const frame = (await canvas.boundingBox())!;
          expect(frame.width).toBeGreaterThan(300);
          expect(frame.height).toBeGreaterThan(260);
          const documentOverflow = await view.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          expect(documentOverflow).toBeLessThanOrEqual(1);
          await view.getByRole('button', { name: '2.5D', exact: true }).click();
          await expect(view.getByRole('button', { name: '2.5D', exact: true })).toHaveAttribute('aria-pressed', 'true');
          if (zoom === 1 && width === 1280 && language === 'EN') {
            const full = view.getByRole('button', { name: 'Full screen', exact: true });
            await full.click();
            await expect(full).toHaveAttribute('aria-pressed', 'true');
            await full.click();
            await expect(full).toHaveAttribute('aria-pressed', 'false');
          }
          if (process.env.NRI_R62_EVIDENCE === '1' && (width === 1280 && zoom === 1.25 || width === 1920 && zoom === 1)) {
            await view.screenshot({path: info.outputPath('studio-' + width + '-' + Math.round(100*zoom) + '-' + language.toLowerCase() + '.png')});
          }
          await view.getByRole('button', { name: '2D', exact: true }).click();
          await expect(view.getByRole('button', { name: '2D', exact: true })).toHaveAttribute('aria-pressed', 'true');
          observations.push({ width, height, zoom, language, canvasWidth: Math.round(frame.width), canvasHeight: Math.round(frame.height), documentOverflow });
        }
      } finally { await context.close(); }
    }
  }
  if (process.env.NRI_R62_EVIDENCE === '1') await writeFile(info.outputPath('layout-matrix.json'), JSON.stringify(observations, null, 2));
});
