import { expect, test, type Page } from '@playwright/test';
import type { PublicToken } from '@nri/contracts';
import type { SceneGeometry, ScenePoint } from '@nri/contracts/geometry';
import { waitForMovableToken } from './helpers/tabletop';

test.use({ locale: 'en-US', reducedMotion: 'reduce' });

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function drag(page: Page, from: ScenePoint, to: ScenePoint) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
}

test('GM cuts a door and window into an existing wall and the saved door controls player movement', async ({ page: gm, browser, baseURL }, info) => {
  const guest = await browser.newContext({ baseURL, locale: 'en-US', reducedMotion: 'reduce' });
  const player = await guest.newPage();
  try {
    const register = async (page: Page, displayName: string) => {
      const response = await page.request.post('/api/auth/register', {
        data: { displayName, email: `${crypto.randomUUID()}@example.test`, password: crypto.randomUUID() },
      });
      expect(response.status()).toBe(201);
      return (await response.json()).user.id as string;
    };
    await register(gm, 'Opening guide');
    const owner = await register(player, 'Opening guest');
    const campaignResponse = await gm.request.post('/api/campaigns', { data: { title: 'The gate and the window' } });
    expect(campaignResponse.status()).toBe(201);
    const { campaign } = await campaignResponse.json();
    const inviteResponse = await gm.request.post('/api/invitations', { data: { campaignId: campaign.id } });
    expect(inviteResponse.status()).toBe(201);
    const { invitation } = await inviteResponse.json();
    expect((await player.request.post('/api/invitations/' + encodeURIComponent(invitation) + '/accept')).ok()).toBe(true);
    const sceneResponse = await gm.request.post('/api/scenes', { data: { campaignId: campaign.id, title: 'The test passage' } });
    expect(sceneResponse.status()).toBe(201);
    const { scene } = await sceneResponse.json();
    const geometryPath = `/api/scenes/${scene.id}/geometry`;
    const readGeometry = async (): Promise<SceneGeometry> => {
      const response = await gm.request.get(geometryPath);
      expect(response.ok()).toBe(true);
      return response.json();
    };
    async function addPlayerToken(name: string, y: number) {
      const added = await gm.request.post('/api/tokens', { data: { sceneId: scene.id, name, x: 18, y } });
      expect(added.status()).toBe(201);
      const { token } = await added.json();
      expect((await gm.request.post(`/api/tokens/${token.id}/owner`, { data: { ownerUserId: owner } })).ok()).toBe(true);
      return token.id as string;
    }
    const walker = await addPlayerToken('Door trial', 15);
    const windowTrial = await addPlayerToken('Window trial', 23);
    const tableUrl = `/#campaigns/${campaign.id}/table`;
    async function waitForBoard(page: Page) {
      await expect(page.locator('.live-status')).toHaveText('Live');
      await expect(page.locator('.table-canvas canvas')).toBeVisible();
    }
    async function fit(page: Page) {
      await button(page, 'Fit scene').click();
      const bounds = (await page.locator('.table-canvas canvas').boundingBox())!;
      const scale = Math.max(.1, Math.min(4, Math.min(bounds.width / scene.width, bounds.height / scene.height) * .9));
      return (x: number, y: number) => ({
        x: bounds.x + bounds.width / 2 + (x - scene.width / 2) * scale,
        y: bounds.y + bounds.height / 2 + (y - scene.height / 2) * scale,
      });
    }
    await Promise.all([gm.goto(tableUrl), player.goto(tableUrl)]);
    await Promise.all([waitForBoard(gm), waitForBoard(player)]);
    const selected = gm.getByRole('group', { name: 'Selected obstacle' });
    const editor = button(gm, 'Obstacles');
    await editor.click();
    await expect(gm.locator('.geometry-editor [role=status]')).toHaveCount(0);
    let gmPoint = await fit(gm);
    await button(gm, 'Draw wall').click();
    await drag(gm, gmPoint(960, 480), gmPoint(960, 1488));
    await expect(selected.locator('strong')).toHaveText('Wall');
    await expect(button(gm, 'Delete obstacle')).toBeEnabled();
    expect((await readGeometry()).obstacles).toHaveLength(1);

    await button(gm, 'Draw door').click();
    const doorway = gmPoint(960, 720);
    await gm.mouse.click(doorway.x, doorway.y);
    await expect(gm.getByLabel('Door state')).toHaveValue('CLOSED');
    await expect(gm.getByLabel('Door state')).toBeEnabled();
    await button(gm, 'Draw window').click();
    await drag(gm, gmPoint(960, 1152), gmPoint(960, 1056));
    await expect(selected.locator('strong')).toHaveText('Window');
    await expect(button(gm, 'Remove and leave gap')).toBeEnabled();

    const pieces = (await readGeometry()).obstacles.sort((a, b) => a.start.y - b.start.y);
    expect(pieces.map(({ kind }) => kind)).toEqual(['WALL', 'DOOR', 'WALL', 'WINDOW', 'WALL']);
    expect(pieces.slice(1).map(({ start }) => start)).toEqual(pieces.slice(0, -1).map(({ end }) => end));
    expect(pieces[3]).toMatchObject({ start: { x: 960, y: 1056 }, end: { x: 960, y: 1152 }, blocksVision: false });
    await gm.getByText('Movement and vision', { exact: true }).click();
    const policy = gm.getByLabel('Restrict movement', { exact: true });
    await expect(policy).toBeEnabled();
    await policy.click();
    await expect(policy).toBeChecked();
    await gm.getByText('Movement and vision', { exact: true }).click();

    let playerPoint = await fit(player);
    const checkMove = async (id: string, y: number, from: number, to: number, arrived: boolean) => {
      const start = playerPoint(from * 48, y);
      await waitForMovableToken(player, start);
      const blocked = player.getByRole('alert').filter({ hasText: 'Movement is blocked.' });
      if (!arrived) await expect(blocked).toBeHidden();
      await drag(player, start, playerPoint(to * 48, y));
      if (!arrived) await expect(blocked).toBeVisible();
      await expect.poll(async () => {
        const response = await player.request.get(`/api/scenes/${scene.id}/tokens`);
        return ((await response.json()) as PublicToken[]).find(token => token.id === id)?.x;
      }).toBe(arrived ? to : from);
    };
    const selectDoor = async () => {
      await button(gm, 'Select obstacle').click();
      gmPoint = await fit(gm);
      const { start, end } = (await readGeometry()).obstacles.find(item => item.kind === 'DOOR')!;
      const at = gmPoint((start.x + end.x) / 2, (start.y + end.y) / 2);
      await gm.mouse.click(at.x, at.y);
      const state = gm.getByRole('combobox', { name: 'Door state', exact: true });
      await expect(state).toBeEnabled();
      return state;
    };
    await checkMove(walker, 720, 18, 22, false);
    let doorState = await selectDoor();
    await doorState.selectOption('OPEN');
    await expect(doorState).toHaveValue('OPEN');
    await checkMove(walker, 720, 18, 22, true);
    await checkMove(windowTrial, 1104, 18, 22, false);
    const beforeReload = await readGeometry();
    await gm.screenshot({ path: info.outputPath('wall-openings.png'), animations: 'disabled' });

    await Promise.all([gm.reload(), player.reload()]);
    await Promise.all([waitForBoard(gm), waitForBoard(player)]);
    expect(await readGeometry()).toEqual(beforeReload);
    await editor.click();
    await expect(gm.locator('.geometry-editor [role=status]')).toHaveCount(0);
    gmPoint = await fit(gm);
    playerPoint = await fit(player);
    doorState = await selectDoor();
    await expect(doorState).toHaveValue('OPEN');
    await checkMove(walker, 720, 22, 18, true);
    await doorState.selectOption('CLOSED');
    await expect(doorState).toHaveValue('CLOSED');
    const closedSnapshot = await readGeometry();
    await Promise.all([gm.reload(), player.reload()]);
    await Promise.all([waitForBoard(gm), waitForBoard(player)]);
    expect(await readGeometry()).toEqual(closedSnapshot);
    playerPoint = await fit(player);
    await checkMove(walker, 720, 18, 22, false);

    await editor.click();
    await expect(gm.locator('.geometry-editor [role=status]')).toHaveCount(0);
    gmPoint = await fit(gm);
    const fromWall = gmPoint(960, 576);
    const toWall = gmPoint(1008, 576);
    await gm.mouse.click(fromWall.x, fromWall.y);
    await expect(selected.locator('strong')).toHaveText('Wall');
    await drag(gm, fromWall, toWall);
    const preview = gm.getByRole('group', { name: 'Wall move preview' });
    await expect(preview).toBeVisible();
    expect(await readGeometry()).toEqual(closedSnapshot);
    await gm.keyboard.press('Escape');
    await expect(preview).toHaveCount(0);
    expect(await readGeometry()).toEqual(closedSnapshot);
    await drag(gm, fromWall, toWall);
    await expect(preview).toBeVisible();
    await gm.screenshot({ path: info.outputPath('group-preview.png') });
    await button(gm, 'Move wall and openings').click();
    await expect.poll(async () => (await readGeometry()).obstacles.every(obstacle => obstacle.start.x === 1008 && obstacle.end.x === 1008)).toBe(true);
    await expect(button(gm, 'Undo')).toBeEnabled();
    await button(gm, 'Undo').click();
    await expect.poll(async () => (await readGeometry()).obstacles.every(obstacle => obstacle.start.x === 960 && obstacle.end.x === 960)).toBe(true);
    await expect(button(gm, 'Redo')).toBeEnabled();
    await button(gm, 'Redo').click();
    await expect.poll(async () => (await readGeometry()).obstacles.every(obstacle => obstacle.start.x === 1008)).toBe(true);
    await gm.reload();
    await waitForBoard(gm);
    await editor.click();
    await expect(button(gm, 'Undo')).toBeEnabled();
    await button(gm, 'Undo').click();
    await expect.poll(async () => (await readGeometry()).obstacles.every(obstacle => obstacle.start.x === 960)).toBe(true);
    await expect(button(gm, 'Redo')).toBeEnabled();
    gmPoint = await fit(gm);
    await selectDoor();
    await drag(gm, gmPoint(960, 720), gmPoint(1008, 816));
    const doorId = pieces[1]!.id;
    await expect.poll(async () => (await readGeometry()).obstacles.find(item => item.id === doorId)?.start).toEqual({ x: 960, y: 798 });
    const moved = (await readGeometry()).obstacles.sort((a, b) => a.start.y - b.start.y);
    expect(moved.slice(1).map(({ start }) => start)).toEqual(moved.slice(0, -1).map(({ end }) => end));
    await expect(gm.getByLabel('Door state')).toBeEnabled();
    await drag(gm, gmPoint(960, 834), gmPoint(960, 912));
    await expect.poll(async () => (await readGeometry()).obstacles.find(item => item.id === doorId)?.end).toEqual({ x: 960, y: 912 });

    await gm.reload();
    await waitForBoard(gm);
    await editor.click();
    await expect(gm.locator('.geometry-editor [role=status]')).toHaveCount(0);
    gmPoint = await fit(gm);
    const movedDoor = gmPoint(960, 852);
    await gm.mouse.click(movedDoor.x, movedDoor.y);
    await expect(gm.getByLabel('Door state')).toHaveValue('CLOSED');
    await button(gm, 'Remove and fill with wall').click();
    await expect(selected.locator('strong')).toHaveText('Wall');
    await expect(gm.locator('.geometry-editor [role=status]')).toHaveCount(0);
    expect((await readGeometry()).obstacles.find(item => item.id === doorId)).toMatchObject({ kind: 'WALL', end: { x: 960, y: 912 } });

    gmPoint = await fit(gm);
    const windowAt = gmPoint(960, 1104);
    await gm.mouse.click(windowAt.x, windowAt.y);
    await expect(selected.locator('strong')).toHaveText('Window');
    await button(gm, 'Remove and leave gap').click();
    await expect.poll(async () => (await readGeometry()).obstacles.some(item => item.kind === 'WINDOW')).toBe(false);
    await checkMove(windowTrial, 1104, 18, 22, true);
  } finally { await guest.close(); }
});
