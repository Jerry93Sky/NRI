const { chromium, expect } = require(require.resolve('@playwright/test', { paths: ['./apps/web'] }));
const { mkdir, writeFile } = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const path = require('node:path');

const urls = { prototype: process.env.R21_PROTOTYPE, before: process.env.R21_BEFORE, after: process.env.R21_AFTER };
const local = new Set(['localhost', '127.0.0.1']);
for (const [label, url] of Object.entries(urls)) {
  if (!url || !local.has(new URL(url).hostname) || new URL(url).port === '35443') {
    throw new Error(`Set an isolated loopback URL for ${label}. The script creates synthetic records.`);
  }
}
const output = path.resolve(process.env.R21_COMPARE_OUTPUT || '.data/rebuild-r21/comparison');
const art = path.resolve('prototypes/rebuild-r1/art');
const viewport = { width: 1366, height: 768 };
const layouts = [
  ['gm-a', 'immersion', 'gm', false], ['gm-b', 'console', 'gm', true], ['gm-c', 'context', 'gm', false],
  ['player-a', 'compact', 'player', false], ['player-b', 'expanded', 'player', true],
];

async function json(request, route, options) {
  const response = await request.fetch(route, options);
  if (!response.ok()) throw new Error(`${options?.method ?? 'GET'} ${route} failed (${response.status()})`);
  return response.status() === 204 ? undefined : response.json();
}

async function fixture(gm, player) {
  const register = (request, displayName) => json(request, '/api/auth/register', { method: 'POST', data: {
    displayName, email: `${randomUUID()}@comparison.example.test`, password: randomUUID(),
  } });
  const [,{ user }] = await Promise.all([register(gm, 'Смотритель таможни'), register(player, 'Мира Ясень')]);
  const { campaign } = await json(gm, '/api/campaigns', { method: 'POST', data: { title: 'Грейхейвен' } });
  const invitation = await json(gm, '/api/invitations', { method: 'POST', data: { campaignId: campaign.id } });
  await json(player, `/api/invitations/${invitation.invitation}/accept`, { method: 'POST' });
  const upload = (filename, category) => json(gm, `/api/campaigns/${campaign.id}/assets?category=${category}`, {
    method: 'POST', multipart: { file: require('node:fs').createReadStream(path.join(art, filename)) },
  }).then(({ asset }) => asset.id);
  const map = await upload('greyhaven.webp', 'MAP');
  const portrait = await upload('mira.webp', 'TOKEN');
  const { scene } = await json(gm, '/api/scenes', { method: 'POST', data: { campaignId: campaign.id, title: 'Таможня', backgroundAssetId: map } });
  const width = 1536, height = 1024;
  await json(gm, `/api/scenes/${scene.id}`, { method: 'PATCH', data: { expectedVersion: scene.version, width, height } });
  const token = (name, x, y, color, extra = {}) => json(gm, '/api/tokens', { method: 'POST', data: {
    sceneId: scene.id, name, x: x * width / scene.gridSize, y: y * height / scene.gridSize, color, ...extra,
  } });
  const { token: hero } = await token('Мира Ясень', .38, .66, '#8bc7ad', { imageAssetId: portrait });
  await json(gm, `/api/tokens/${hero.id}/owner`, { method: 'POST', data: { ownerUserId: user.id } });
  await token('Контрабандист', .69, .37, '#476c80', { hidden: true });
  await token('Сундук с печатью', .81, .65, '#b39556');
  return { route: `/#campaigns/${campaign.id}/table`, map };
}

async function record(page, selector, build, mode) {
  const surface = page.locator(selector).first();
  await expect(surface).toBeVisible();
  const board = await surface.evaluate(element => {
    const bounds = element.getBoundingClientRect();
    return { top: Math.round(bounds.y), width: Math.round(bounds.width), height: Math.round(bounds.height) };
  });
  await page.screenshot({ path: path.join(output, `${build}-${mode}.png`), animations: 'disabled' });
  return { build, mode, board };
}

async function main() {
  await mkdir(output, { recursive: true });
  const browser = await chromium.launch();
  try {
    const options = { baseURL: urls.before, viewport, locale: 'ru-RU', reducedMotion: 'reduce' };
    const [gm, player, prototype] = await Promise.all([browser.newContext(options), browser.newContext(options), browser.newContext({ viewport })]);
    const { route, map } = await fixture(gm.request, player.request);
    const metrics = [];
    for (const [mode, layout, role, panelOpen] of layouts) {
      const sample = await prototype.newPage();
      await sample.goto(`${urls.prototype}/#${mode}`);
      metrics.push(await record(sample, '.board', 'r1', mode));
      await sample.close();
      for (const build of ['before', 'after']) {
        const page = await (role === 'gm' ? gm : player).newPage();
        const artwork = page.waitForResponse(response => new URL(response.url()).pathname === `/api/assets/${map}` && response.ok());
        await page.goto(new URL(route, urls[build]).href);
        await expect(page.locator('.live-status.online')).toBeVisible();
        await page.getByRole('button', { name: 'RU', exact: true }).click();
        await page.locator('.r2-layout-picker select').selectOption(layout);
        const rail = page.locator('.right-rail');
        if (panelOpen === (await rail.evaluate(element => element.classList.contains('collapsed')))) await rail.locator('.rail-toggle').click();
        await expect(page.locator(`[data-layout="${layout}"] canvas`).first()).toBeVisible();
        await artwork;
        await page.evaluate(async src => {
          const image = new Image();
          image.src = src;
          await image.decode();
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        }, `/api/assets/${map}`);
        metrics.push(await record(page, '.table-main canvas', build, mode));
        await page.close();
      }
    }
    await writeFile(path.join(output, 'comparison.json'), JSON.stringify({ viewport, locale: 'ru-RU', metrics }, null, 2) + '\n');
    console.log(`Compared ${metrics.length} captures from the R1 prototype and the two live layouts.`);
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
