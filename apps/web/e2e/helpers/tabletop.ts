import { expect, type Page } from '@playwright/test';

export async function useAdvancedTable(page: Page) {
  const menu = page.locator('.first-table-header > details > summary');
  if (!await menu.isVisible()) return;
  await menu.click();
  await page.getByRole('button', { name: 'Advanced tabletop', exact: true }).click();
  await expect(menu).toHaveCount(0);
}

export async function revealTableControls(page: Page, selector: 'preparation-tools' | 'scene-commands' | 'player-drawing-disclosure') {
  const disclosure = page.locator(`.recovery-table details.${selector}`);
  const summary = disclosure.locator(':scope > summary');
  await expect(summary).toBeVisible();
  if (!await disclosure.getAttribute('open').then(value => value !== null)) await summary.click();
}

type ScreenPoint = { x: number; y: number };

export async function waitForMovableToken(page: Page, target: ScreenPoint | (() => Promise<ScreenPoint>)) {
  const canvas = page.locator('.table-canvas canvas');
  let point: ScreenPoint | undefined;
  await expect.poll(async () => {
    point = typeof target === 'function' ? await target() : target;
    const { x, y } = point;
    await page.mouse.move(x - 12, y);
    await page.mouse.move(x, y);
    return canvas.evaluate((surface) => getComputedStyle(surface).cursor);
  }).toBe('grab');
  return point!;
}

export async function dragOnBoard(page: Page, board: {width: number; height: number; gridSize: number}, from: [number, number], to: [number, number]) {
  await page.getByRole('button', { name: 'Fit scene', exact: true }).click();
  const bounds = (await page.locator('.table-canvas canvas').first().boundingBox())!;
  const scale = Math.min(bounds.width / board.width, bounds.height / board.height) * 0.9;
  const point = ([x, y]: [number, number]) => ({
    x: bounds.x + (bounds.width - board.width * scale) / 2 + x * board.gridSize * scale,
    y: bounds.y + (bounds.height - board.height * scale) / 2 + y * board.gridSize * scale,
  });
  const a = point(from);
  const b = point(to);
  await waitForMovableToken(page, a);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
}
