import { expect, test } from '@playwright/test';
import type { MapProject } from '@nri/contracts/map-studio';

const library = '/api/map-studio/projects';
const examples = ['The Old Forest Road', 'The Forgotten Clearing', 'The Hollow Vault', 'Brookhaven Village'];
const shotSizes = [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }, { width: 2560, height: 1440 }];

test('capture Map Studio example evidence', async ({ browser }, testInfo) => {
  test.skip(process.env.NRI_MAP_STUDIO_EVIDENCE !== '1', 'Run explicitly to collect browser screenshots and video');
  test.setTimeout(150_000);
  const context = await browser.newContext({
    locale: 'en-US', viewport: shotSizes[0]!, recordVideo: { dir: testInfo.outputPath('video'), size: { width: 1366, height: 768 } },
  });
  try {
    const page = await context.newPage();
    const signUp = await page.request.post('/api/auth/register', { data: {
      displayName: 'Map Workshop Guide', email: crypto.randomUUID() + '@example.test', password: 'map-evidence-test-only',
    } });
    expect(signUp.status()).toBe(201);
    const campaignReply = await page.request.post('/api/campaigns', { data: { title: 'Map Workshop examples', description: '' } });
    expect(campaignReply.status()).toBe(201);
    const { campaign } = await campaignReply.json();
    for (const [i, title] of examples.entries()) {
      await page.goto('/#maps');
      await page.setViewportSize(shotSizes[i % shotSizes.length]!);
      await page.getByRole('button', { name: 'Use example: ' + title, exact: true }).click();
      await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
      const id = new URL(page.url()).hash.split('/')[1]!;
      const url = library + '/' + id;
      const profile = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth, document: document.documentElement.scrollWidth,
        canvas: document.querySelector('[data-testid="map-studio-canvas"]')?.getBoundingClientRect().width ?? 0,
      }));
      expect(profile.document).toBeLessThanOrEqual(profile.viewport + 1);
      expect(profile.canvas).toBeGreaterThan(600);
      await page.screenshot({ path: testInfo.outputPath('example-' + (i + 1) + '-2d.png') });
      await page.getByRole('button', { name: '2.5D', exact: true }).click();
      await expect(page.getByRole('button', { name: '2.5D', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await page.screenshot({ path: testInfo.outputPath('example-' + (i + 1) + '-25d.png') });
      if (i === 3) {
        await page.getByText('Map settings', { exact: true }).click();
        await page.getByLabel('Show roofs in studio').uncheck();
        await page.screenshot({ path: testInfo.outputPath('example-4-cutaway.png') });
      }
      await expect(page.locator('.map-editor-footer [role=status]')).toContainText('Saved');
      const { project } = await (await page.request.get(url)).json() as { project: MapProject };
      for (const projection of ['TOP_DOWN', 'DIMETRIC']) {
        if (i === 3 && projection === 'DIMETRIC') {
          await page.getByRole('button', { name: 'Publish scene', exact: true }).click();
          const panel = page.getByRole('dialog', { name: 'Publish map' });
          await panel.getByLabel('Campaign').selectOption(campaign.id);
          await panel.getByRole('button', { name: 'Create scene' }).click();
          await expect(panel.getByRole('button', { name: 'Open GM scene' })).toBeVisible();
          await page.screenshot({ path: testInfo.outputPath('example-publication.png') });
          continue;
        }
        const published = await page.request.post(url + '/publish', { data: {
          revision: project.revision, campaignId: campaign.id, projection, requestId: crypto.randomUUID(),
        } });
        expect(published.status()).toBe(201);
      }
      await expect(page.locator('.map-editor-footer [role=status]')).toContainText('Saved');
    }
    const scenes = await (await page.request.get('/api/campaigns/' + campaign.id + '/scenes')).json() as { projection: string }[];
    expect(scenes.filter(scene => scene.projection === 'DIMETRIC')).toHaveLength(4);
    expect(scenes.filter(scene => scene.projection === 'TOP_DOWN')).toHaveLength(4);
  } finally { await context.close(); }
});
