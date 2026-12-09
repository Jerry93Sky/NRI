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
