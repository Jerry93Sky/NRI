import { expect, test, type Locator, type Page } from '@playwright/test';

test.use({ actionTimeout: 12_000 });

async function register(page: Page, displayName: string) {
  const response = await page.request.post('/api/auth/register', {
    data: { displayName, email: crypto.randomUUID() + '@example.test', password: crypto.randomUUID() },
  });
  expect(response.status()).toBe(201);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Your campaigns' })).toBeVisible();
}

test('campaign doors retain chosen genres, construction, uploads and authorized transitions', async ({ browser, baseURL }, info) => {
  const ownerCtx = await browser.newContext({ baseURL, locale: 'en-US', viewport: { width: 1366, height: 768 } });
  const guestCtx = await browser.newContext({ baseURL, locale: 'en-US', viewport: { width: 1366, height: 768 } });
  try {
    const owner = await ownerCtx.newPage();
    const guest = await guestCtx.newPage();
    await register(owner, 'Door designer');
    await register(guest, 'Guest curator');
    const starter = await owner.request.post('/api/campaigns', { data: { title: 'Existing illustrated door' } });
    expect(starter.status()).toBe(201);
    await owner.reload();
    const door = (page: Page, title: string) => page.getByRole('button', { name: title, exact: true });
    const art = (page: Page, title: string) => door(page, title).locator('.door-painting');
    await expect(art(owner, 'Existing illustrated door')).toHaveAttribute('data-mode', 'illustrated');

    async function create(title: string, genre: string, material: string) {
      await owner.getByRole('button', { name: 'Create a new adventure', exact: true }).click();
      const dialog = owner.getByRole('dialog');
      await dialog.getByLabel('Campaign name').fill(title);
      await dialog.getByText('Genre and door appearance', { exact: true }).click();
      await dialog.getByLabel('Genre', { exact: true }).selectOption(genre);
      await dialog.getByRole('button', { name: 'Use genre suggestion' }).click();
      await expect(dialog.locator('.door-studio-preview .crafted-door')).toHaveAttribute('data-material', material);
      if (process.env.NRI_DOOR_EVIDENCE === '1' && genre === 'science-fiction') {
        await dialog.getByRole('button', { name: 'Preview opening' }).click();
        await owner.screenshot({ path: info.outputPath('door-studio-orbital.png'), animations: 'disabled' });
        await dialog.getByRole('button', { name: 'Close preview' }).click();
      }
      const result = owner.waitForResponse(response => response.url().endsWith('/api/campaigns') && response.request().method() === 'POST');
      await dialog.getByRole('button', { name: 'Create', exact: true }).click();
      const response = await result;
      expect(response.status()).toBe(201);
      const { campaign } = await response.json();
      expect(campaign.doorSettings).toMatchObject({ genre, mode: 'studio', material });
      await expect(owner.locator('.campaign-lobby')).toBeVisible();
      await owner.getByRole('button', { name: 'EVERDOOR', exact: true }).click();
      await expect(art(owner, title)).toHaveAttribute('data-material', material);
      return campaign.id as string;
    }

    const guild = 'Briar Keep';
    const orbit = 'Aster Relay';
    const city = 'Copper Street';
    const guildId = await create(guild, 'fantasy', 'timber');
    await create(orbit, 'science-fiction', 'brushed-metal');
    const cityId = await create(city, 'modern', 'frosted-glass');
    await owner.reload();

    const details = (page: Page, title: string) => page.locator('.door-card').filter({ has: door(page, title) })
      .getByRole('button', { name: 'Campaign details', exact: true });
    async function edit(title: string): Promise<Locator> {
      await details(owner, title).click();
      await owner.getByRole('dialog', { name: title, exact: true }).getByRole('button', { name: 'Edit campaign door' }).click();
      return owner.getByRole('dialog', { name: 'Door Studio', exact: true });
    }
    async function save(studio: Locator, id: string) {
      const response = owner.waitForResponse(r => r.url().endsWith('/api/campaigns/' + id + '/door') && r.request().method() === 'PATCH');
      await studio.getByRole('button', { name: 'Save door', exact: true }).click();
      expect((await response).status()).toBe(200);
      await expect(studio).not.toBeVisible();
      await owner.keyboard.press('Escape');
    }
    const studio = await edit(guild);
    await studio.getByLabel('Detail to edit').selectOption('frame');
    await studio.getByRole('button', { name: 'Square', exact: true }).click();
    await studio.getByLabel('Detail to edit').selectOption('hardware');
    await studio.getByRole('button', { name: 'Lever', exact: true }).click();
    await studio.getByLabel('Light color').fill('#52a364');
    await save(studio, guildId);
    await owner.reload();
    await expect(art(owner, guild)).toHaveAttribute('data-frame', 'square');
    await expect(art(owner, guild).locator('.crafted-handle')).toHaveAttribute('data-hardware', 'lever');
    await expect(art(owner, orbit)).toHaveAttribute('data-material', 'brushed-metal');
    await expect(art(owner, city)).toHaveAttribute('data-material', 'frosted-glass');
    if (process.env.NRI_DOOR_EVIDENCE === '1') await owner.screenshot({ path: info.outputPath('door-catalogue.png'), animations: 'disabled' });

    const cityStudio = await edit(city);
    const image = await owner.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 224; canvas.height = 144;
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#4d6760'; context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = '#c49e60'; context.fillRect(75, 12, 72, 132);
      context.fillStyle = '#253034'; context.fillRect(81, 18, 60, 126);
      context.fillStyle = '#e2c073'; context.fillRect(119, 70, 18, 4);
      return canvas.toDataURL('image/png').split(',')[1]!;
    });
    await cityStudio.getByLabel('Door artwork').selectOption('image');
    await cityStudio.getByLabel('Door image', { exact: true }).setInputFiles({
      name: 'original-door.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64'),
    });
    await expect(cityStudio.locator('.photo-door')).toHaveAttribute('data-ready', 'true');
    await save(cityStudio, cityId);
    await owner.reload();
    await expect(art(owner, city)).toHaveAttribute('data-mode', 'image');
    await expect(art(owner, city)).toHaveAttribute('data-ready', 'true');
    expect((await guest.request.get('/api/campaigns/' + cityId + '/door/image')).status()).toBe(404);
    const wrongActor = await guest.request.patch('/api/campaigns/' + cityId + '/door', {
      data: { expectedVersion: 2, door: { appearance: { mode: 'image', genre: 'modern', lightColor: '#ffffff', lightIntensity: 95 } } },
    });
    expect(wrongActor.status()).toBe(403);

    await door(owner, city).click();
    const invitationResponse = owner.waitForResponse(response => response.url().endsWith('/api/invitations') && response.request().method() === 'POST');
    await owner.getByRole('button', { name: 'Invite players', exact: true }).click();
    const { invitation } = await (await invitationResponse).json();
    await guest.goto('/?invite=' + encodeURIComponent(invitation));
    await expect(guest.locator('.campaign-lobby')).toBeVisible();
    await guest.getByRole('button', { name: 'EVERDOOR', exact: true }).click();
    await expect(art(guest, city)).toHaveAttribute('data-ready', 'true');
    await expect(door(guest, guild)).toHaveCount(0);
    await details(guest, city).click();
    await expect(guest.getByRole('button', { name: 'Edit campaign door' })).toHaveCount(0);
    await guest.keyboard.press('Escape');
    await guest.emulateMedia({ reducedMotion: 'reduce' });
    await door(guest, city).click();
    await expect(guest.locator('.campaign-lobby')).toBeVisible();
    await expect(guest.locator('.table-canvas')).toHaveCount(0);
  } finally { await Promise.all([ownerCtx.close(), guestCtx.close()]); }
});
