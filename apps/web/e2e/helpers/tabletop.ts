import { expect, type Page } from '@playwright/test';

export async function waitForMovableToken(page: Page, { x, y }: { x: number; y: number }) {
  const canvas = page.locator('.table-canvas canvas');
  await expect.poll(async () => {
    await page.mouse.move(x - 12, y);
    await page.mouse.move(x, y);
    return canvas.evaluate((surface) => getComputedStyle(surface).cursor);
  }).toBe('grab');
}
