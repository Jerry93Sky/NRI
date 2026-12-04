import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { rulesetExportSchema } from '@nri/contracts/rule-http';
import { authorTutorial } from './support/homebrewAuthor';

test('Russian library respects light theme, reduced motion and keyboard dialog focus', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ baseURL: baseURL!, locale: 'ru-RU', reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    expect(
      (
        await page.request.post('/api/auth/register', {
          data: {
            email: crypto.randomUUID() + '@example.test',
            password: crypto.randomUUID(),
            displayName: 'Автор',
          },
        })
      ).status()
    ).toBe(201);
    await page.addInitScript(() => {
      localStorage.setItem('nri:theme', 'light');
      localStorage.setItem('everdoor.decorative-motion', 'off');
    });
    await page.goto('/#rulesets');
    const library = page.getByRole('region', { name: 'Библиотека систем', exact: true });
    await expect(library).toHaveCSS('color-scheme', 'light');
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
    const open = library.getByRole('button', { name: 'Новая система', exact: true });
    await expect(open).toBeEnabled();
    await open.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Новая система' });
    await expect(dialog.getByLabel('Название системы', { exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(open).toBeFocused();
  } finally {
    await context.close();
  }
});

test('a rules author builds, tests and publishes a new character system without code', async ({ page }) => {
  const account = {
    email: 'author-' + crypto.randomUUID() + '@example.test',
    password: crypto.randomUUID() + 'Aa',
    displayName: 'Rule author',
  };
  expect((await page.request.post('/api/auth/register', { data: account })).status()).toBe(201);
  await page.goto('/');
  const tutorial = await authorTutorial(page);
  expect(tutorial.pin.formatVersion).toBe(2);
  expect(tutorial.pin.digest).toMatch(/^[a-f0-9]{64}$/);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const archive = await (await download).path();
  expect(archive).toBeTruthy();
  const raw = await readFile(archive!);
  expect(rulesetExportSchema.parse(JSON.parse(raw.toString())).pin).toEqual(tutorial.pin);
  await page.getByRole('button', { name: 'Duplicate system', exact: true }).click();
  const copy = tutorial.name + ' (copy)';
  await expect(page.getByRole('heading', { name: copy, exact: true })).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Studio sections' })
    .getByRole('button', { name: 'Versions', exact: true })
    .click();
  await expect(page.getByRole('button', { name: 'Publish version', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Archive system', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Restore system', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Ruleset Library/ }).click();
  await page.getByRole('button', { name: 'Archive', exact: true }).click();
  await page.getByRole('button', { name: copy, exact: true }).click();
  await page
    .getByRole('navigation', { name: 'Studio sections' })
    .getByRole('button', { name: 'Versions', exact: true })
    .click();
  await page.getByRole('button', { name: 'Restore system', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Archive system', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Ruleset Library/ }).click();
  const file = page.locator('input[type="file"]');
  await file.setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(page.getByRole('alert')).toBeVisible();
  await file.setInputFiles({ name: 'rules.json', mimeType: 'application/json', buffer: raw });
  await expect(page.getByRole('heading', { name: tutorial.name, exact: true })).toBeVisible();
  const projects = (await (await page.request.get('/api/rulesets')).json()).items;
  expect(projects).toHaveLength(3);
  expect(projects.find((p: { importedFrom: unknown }) => p.importedFrom)?.importedFrom).toEqual(tutorial.pin);
  await page
    .getByRole('navigation', { name: 'Studio sections' })
    .getByRole('button', { name: 'Sandbox', exact: true })
    .click();
  await page.getByLabel('Lantern oil', { exact: true }).fill('0');
  await page.getByRole('button', { name: 'Run check', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText(/costs.*range/i);
});
