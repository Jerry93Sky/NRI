import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { once } from 'node:events';

const requireWeb = createRequire(new URL('../apps/web/package.json', import.meta.url));
const { chromium, expect } = requireWeb('@playwright/test');
const baseURL = new URL(process.env.NRI_MAP_REVIEW_URL ?? 'http://127.0.0.1:4181');
if (!['127.0.0.1', 'localhost', '[::1]'].includes(baseURL.hostname)) throw new Error('Review requires an isolated loopback development server.');
const ready = await fetch(new URL('/api/ready', baseURL));
if (!ready.ok) throw new Error('Local review API is unavailable.');

const browser = await chromium.launch({ headless: false, args: ['--start-maximized'] });
try {
  const context = await browser.newContext({ baseURL: baseURL.origin, viewport: null, locale: 'ru-RU' });
  const register = await context.request.post('/api/auth/register', { data: {
    displayName: 'Ведущая мастерской', email: randomUUID() + '@example.test', password: randomUUID() + randomUUID(),
  } });
  if (register.status() !== 201) throw new Error('Synthetic review registration failed (' + register.status() + ')');
  const campaign = await context.request.post('/api/campaigns', { data: { title: 'Путешествие в Брукхейвен', description: '' } });
  if (campaign.status() !== 201) throw new Error('Synthetic review campaign creation failed');
  const { campaign: { id: campaignId } } = await campaign.json();
  async function tab(url) {
    const page = await context.newPage();
    await page.goto(url);
    return page;
  }
  async function example(title) {
    const p = await tab('/#maps');
    await p.getByRole('button', { name: 'Открыть пример: ' + title, exact: true }).click();
    await expect(p.getByRole('heading', { name: title, exact: true })).toBeVisible();
    return p;
  }
  const library = await tab('/#maps');
  const forest = await example('Старая лесная дорога');
  const village = await example('Деревня Брукхейвен');
  await village.getByRole('button', { name: '2.5D', exact: true }).click();
  await expect(village.locator('.map-editor-footer [role=status]')).toContainText('Сохранено');
  const inspector = await example('Забытая поляна');
  const inspectionId = new URL(inspector.url()).hash.split('/')[1];
  const { project: clearing } = await (await context.request.get('/api/map-studio/projects/' + inspectionId)).json();
  const tree = clearing.document.elements.find(e => e.kind === 'PROP' && e.asset === 'oak');
  await inspector.getByLabel('Объекты карты', { exact: true }).selectOption(tree.id);
  await expect(inspector.locator('.map-object-properties').getByLabel('Отделка', { exact: true })).toHaveValue('autumn');
  const scene = await tab(village.url());
  await scene.getByRole('button', { name: 'Опубликовать сцену', exact: true }).click();
  const panel = scene.getByRole('dialog', { name: 'Публикация карты' });
  await panel.getByLabel('Кампания').selectOption(campaignId);
  await panel.getByRole('button', { name: 'Создать сцену' }).click();
  const openScene = panel.getByRole('button', { name: 'Открыть сцену ведущего' });
  await expect(openScene).toBeVisible({ timeout: 60000 });
  const scenes = await (await context.request.get('/api/campaigns/' + campaignId + '/scenes')).json();
  const board = scenes.find(s => s.projection === 'DIMETRIC' && s.title === 'Деревня Брукхейвен');
  if (!board) throw new Error('Published dimetric scene was not found');
  const active = await context.request.put('/api/scenes/' + board.id + '/activate', { data: { expectedVersion: board.version } });
  if (!active.ok()) throw new Error('Could not activate synthetic review scene');
  await openScene.click();
  await expect(scene.locator('.table-canvas canvas')).toBeVisible({ timeout: 30000 });
  await expect(forest.getByRole('button', { name: '2D', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(village.getByRole('button', { name: '2.5D', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await library.reload();
  await expect(library.getByRole('button', { name: 'Старая лесная дорога', exact: true })).toBeVisible();
  await inspector.bringToFront();
  console.log('READY: library, forest, village, selected autumn oak, active village scene.');
  await once(browser, 'disconnected');
} finally {
  if (browser.isConnected()) await browser.close();
}
