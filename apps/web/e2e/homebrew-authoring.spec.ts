import { test, expect } from '@playwright/test';
import { authorTutorial } from './support/homebrewAuthor';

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
});
