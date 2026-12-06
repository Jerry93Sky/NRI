const { chromium, expect } = require(require.resolve('@playwright/test', { paths: ['./apps/web'] }));
const { mkdir, mkdtemp, readFile, writeFile } = require('node:fs/promises');
const path = require('node:path');

const sizes = [[1280, 720], [1366, 768], [1920, 1080], [2560, 1440]];
const roleLayouts = { gm: ['immersion', 'console', 'context'], player: ['compact', 'expanded'] };
const out = path.resolve(process.env.R2_VISUAL_OUTPUT || '.data/rebuild-r2/visual');
const origin = process.env.R2_VISUAL_ORIGIN || 'http://127.0.0.1:4187';

async function record(page, meta) {
  const canvas = page.locator('.table-main .table-canvas').first();
  await expect(canvas.locator('canvas')).toBeVisible();
  const metrics = await canvas.evaluate(element => ({
    viewport: [innerWidth, innerHeight], zoom: devicePixelRatio,
    documentFits: document.documentElement.scrollWidth <= innerWidth,
    canvas: [element.clientWidth, element.clientHeight],
  }));
  if (!metrics.documentFits || metrics.canvas[0] < 337 || metrics.canvas[1] < 235) {
    throw new Error('Insufficient tabletop area: ' + JSON.stringify({ ...meta, ...metrics }));
  }
  return { ...meta, ...metrics };
}

async function captureViewport(page, file, zoom) {
  if (zoom === 1) {
    await page.screenshot({ scale: 'device', path: file });
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  try {
    const { visualViewport } = await cdp.send('Page.getLayoutMetrics');
    const { data } = await cdp.send('Page.captureScreenshot', {
      format: 'png', fromSurface: true, captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: visualViewport.clientWidth, height: visualViewport.clientHeight, scale: 1 },
    });
    await writeFile(file, Buffer.from(data, 'base64'));
  } finally { await cdp.detach(); }
}

async function visit(context, session, role, size, zoom, records) {
  await context.addCookies(session[role].cookies);
  const page = await context.newPage();
  await page.goto(origin + '/' + session.path);
  await expect(page.locator('.live-status.online')).toBeVisible();
  await expect(page.locator('.table-main canvas').first()).toBeVisible();
  await page.evaluate(async () => {
    const style = document.querySelector('.scene-tab-wrap.selected .scene-thumbnail')?.style.backgroundImage ?? '';
    const url = /^url\(["']?([^"')]+)["']?\)$/.exec(style)?.[1];
    if (url) {
      const image = new Image();
      image.src = url;
      await image.decode();
    }
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  const pick = page.locator('.r2-layout-picker select');
  for (const language of ['EN', 'RU']) {
    await page.getByRole('button', { name: language, exact: true }).click();
    await expect.poll(() => page.evaluate(() => devicePixelRatio)).toBeCloseTo(zoom, 2);
    for (const layout of roleLayouts[role]) {
      await pick.selectOption(layout);
      await expect(page.locator(`[data-layout="${layout}"]`)).toBeVisible();
      if (layout === 'console' || layout === 'context') {
        const rail = page.locator('.right-rail.collapsed');
        if (await rail.isVisible()) await rail.locator('.rail-toggle').click();
      }
      const meta = { role, layout, language, window: size, requestedZoom: zoom };
      records.push(await record(page, meta));
      if (size[0] === 1280 && language === 'RU') {
        await captureViewport(page, path.join(out, `${role}-${layout}-1280-${zoom}.png`), zoom);
      }
    }
  }
}

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error('Set the path to the local synthetic session written by rebuild-workspace.spec.ts.');
  const session = JSON.parse(await readFile(file, 'utf8'));
  await mkdir(out, { recursive: true });
  const records = [];
  const browser = await chromium.launch();
  try {
    for (const size of sizes) for (const role of Object.keys(roleLayouts)) {
      const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, locale: 'en-US' });
      try { await visit(context, session, role, size, 1, records); }
      finally { await context.close(); }
    }
  } finally { await browser.close(); }

  for (const size of sizes) for (const role of Object.keys(roleLayouts)) {
    const profile = await mkdtemp(path.join(out, 'chrome-'));
    const defaults = path.join(profile, 'Default');
    await mkdir(defaults);
    await writeFile(path.join(defaults, 'Preferences'), JSON.stringify({
      partition: { default_zoom_level: { x: Math.log(1.25) / Math.log(1.2) } },
    }));
    const context = await chromium.launchPersistentContext(profile, {
      channel: 'chromium', viewport: null, locale: 'en-US',
      args: [`--window-size=${size[0]},${size[1] + 88}`],
    });
    try { await visit(context, session, role, size, 1.25, records); }
    finally { await context.close(); }
  }
  await writeFile(path.join(out, 'measurements.json'), JSON.stringify(records, null, 2) + '\n');
  console.log(`${records.length} layout, language, viewport and zoom checks`);
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
