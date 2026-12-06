import { expect, test, type APIResponse, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import type { SceneGeometry } from '@nri/contracts/geometry';
import { mapDocumentSchema, type MapProjection } from '@nri/contracts/map-studio';
import { rulesetBuiltinsSchema } from '@nri/contracts/rule-http';

test.use({ actionTimeout: 12_000 });

const map = new URL('../../../docs/releases/rebuild-r3-evidence/lantern-observatory.json', import.meta.url);
const cases = (['2014', '2024'] as const).flatMap(edition =>
  (['TOP_DOWN', 'DIMETRIC'] as const satisfies readonly MapProjection[]).map(projection => ({ edition, projection })));
const control = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const key = () => ({ 'Idempotency-Key': crypto.randomUUID() });

async function json<T>(pending: Promise<APIResponse>, status: number): Promise<T> {
  const response = await pending;
  const path = new URL(response.url()).pathname.replace(/^\/api\/invitations\/[^/]+\/accept$/, '/api/invitations/{invitation}/accept');
  expect(response.status(), path).toBe(status);
  return response.json();
}

async function account(page: Page, displayName: string) {
  const { user } = await json<{ user: { id: string } }>(page.request.post('/api/auth/register', { data: {
    email: `${crypto.randomUUID()}@example.test`, password: crypto.randomUUID(), displayName,
  } }), 201);
  return user.id;
}

for (const { edition, projection } of cases) {
  test(`D&D ${edition} linked character sight and GM override in ${projection}`, async ({ browser, baseURL }, info) => {
    const expanded = projection === 'DIMETRIC';
    const version = expanded ? '0.3.0' : '0.2.0';
    const scoutName = expanded ? 'Dwarven Scout' : 'Elven Scout';
    const darkvisionFeet = expanded && edition === '2024' ? 120 : 60;
    const speedFt = expanded && edition === '2014' ? 25 : 30;
    const contexts = await Promise.all([0, 1].map(() => browser.newContext({ baseURL, locale: 'en-US',
      viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' })));
    const [gm, player] = await Promise.all(contexts.map(context => context.newPage())) as [Page, Page];
    try {
      const [, playerId] = await Promise.all([account(gm, 'Observatory Keeper'), account(player, scoutName)]);
      const { campaign } = await json<{ campaign: { id: string } }>(gm.request.post('/api/campaigns', { data: {
        title: `Linked Sight ${edition} ${projection} ${crypto.randomUUID().slice(0, 4)}`,
      } }), 201);
      const campaignPath = `/api/campaigns/${campaign.id}`;
      const builtins = rulesetBuiltinsSchema.parse(await (await gm.request.get('/api/rulesets/builtins')).json());
      const { pin } = builtins.items.find(({ pin }) => pin.packageId === `everdoor.dnd-${edition}` && pin.version === version)!;
      await json(gm.request.put(campaignPath + '/rules-lock', { headers: key(), data: { expectedRevision: null, pin } }), 201);
      const { invitation } = await json<{ invitation: string }>(gm.request.post('/api/invitations', { data: { campaignId: campaign.id } }), 201);
      await json(player.request.post(`/api/invitations/${invitation}/accept`), 200);
      const document = mapDocumentSchema.parse(JSON.parse(await readFile(map, 'utf8')));
      const { project } = await json<{ project: { id: string; revision: number } }>(gm.request.post('/api/map-studio/projects', { data: document }), 201);
      const { sceneId } = await json<{ sceneId: string }>(gm.request.post(`/api/map-studio/projects/${project.id}/publish`, { data: {
        campaignId: campaign.id, revision: project.revision, requestId: crypto.randomUUID(), projection,
      } }), 201);
      const base = `/api/scenes/${sceneId}`;
      const scene = (await json<{ id: string; version: number; isActive: boolean; backgroundAssetId: string; projection: MapProjection }[]>(
        gm.request.get(`${campaignPath}/scenes`), 200)).find(row => row.id === sceneId)!;
      expect(scene.projection).toBe(projection);
      if (!scene.isActive) await json(gm.request.put(base + '/activate', { data: { expectedVersion: scene.version } }), 200);

      const drafts = '/api/character-creation-drafts';
      const draft = await json<{ id: string; revision: number }>(player.request.post(drafts, { headers: key(), data: {
        name: scoutName, edition, packageVersion: version, step: 13,
        profile: { biography: 'A synthetic lantern scout.', portrait: null, columns: 1 },
        choices: { classId: 'fighter', originId: expanded ? 'dwarf' : 'high-elf', backgroundId: edition === '2014' ? 'acolyte' : 'soldier',
          method: 'standard-array', strength: 15, dexterity: 13, constitution: 14, intelligence: 8, wisdom: 12, charisma: 10,
          classSkills: edition === '2014' ? ['athletics', 'history'] : ['insight', 'history'],
          ...(!expanded && (edition === '2014' ? { speciesCantrip: 'light' } : { speciesSkill: 'perception' })),
          ...(edition === '2024' && { 'increase-strength': 2, 'increase-constitution': 1 }),
        },
      } }), 201);
      const { template } = await json<{ template: { id: string; revision: number } }>(
        player.request.post(`${drafts}/${draft.id}/finish`, { headers: key(), data: { expectedRevision: draft.revision } }), 201);
      const { admission } = await json<{ admission: { id: string; revision: number } }>(player.request.post(`${campaignPath}/character-admissions`, {
        headers: key(), data: { templateId: template.id, expectedTemplateRevision: template.revision },
      }), 201);
      const { admission: approved } = await json<{ admission: { characterId: string } }>(
        gm.request.post(`${campaignPath}/character-admissions/${admission.id}/decision`, {
          headers: key(), data: { expectedRevision: admission.revision, decision: 'APPROVE' },
        }), 200);

      async function place(name: string, x: number, hidden = false) {
        return (await json<{ token: { id: string; version: number } }>(gm.request.post('/api/tokens', { data: { sceneId, name, x, y: 5.5, hidden } }), 201)).token;
      }
      const token = await place(scoutName, 6.5);
      const marker = await place('Brass Gauge', 8.5);
      const secret = await place('Veiled Keeper', 8, true);
      const { token: assigned } = await json<{ token: typeof token }>(gm.request.post(`/api/tokens/${token.id}/owner`, {
        data: { ownerUserId: playerId },
      }), 200);
      const link = `${campaignPath}/tokens/${token.id}/character`;
      await json(gm.request.patch(link, { headers: key(), data: { characterId: approved.characterId, expectedTokenVersion: assigned.version } }), 200);

      await Promise.all([gm, player].map(async (page) => {
        await page.goto(`/#campaigns/${campaign.id}/table`);
        await expect(page.locator('.live-status')).toHaveText('Live');
        await expect(page.locator('.table-canvas canvas').first()).toBeVisible();
        await control(page, 'Fit scene').click();
      }));
      await control(gm, 'Night').click();
      await expect(control(gm, 'Night')).toHaveAttribute('aria-pressed', 'true');
      if (await control(gm, 'Fog of war').getAttribute('aria-pressed') !== 'true') await control(gm, 'Fog of war').click();
      await expect(control(gm, 'Fog of war')).toHaveAttribute('aria-pressed', 'true');
      await control(gm, 'Obstacles').click();
      await gm.getByText('Movement and vision', { exact: true }).click();
      await control(gm, 'Lighting').click();
      await gm.getByText('Vision and fog', { exact: true }).click();
      const activeVision = gm.getByRole('checkbox', { name: 'Light affects vision' });
      const save = async () => {
        await control(gm, 'Save lighting').click();
        await expect(gm.getByText('Lighting saved.', { exact: true })).toBeVisible();
      };
      if (!await activeVision.isChecked()) { await activeVision.check(); await save(); }
      await gm.getByLabel('Token vision', { exact: true }).selectOption(token.id);
      await expect(gm.getByText('Vision from character sheet', { exact: true })).toBeVisible();
      const darkvision = gm.getByLabel('Darkvision (ft)', { exact: true });
      await expect(darkvision).toHaveValue(String(darkvisionFeet));

      const privateGeometry = base + '/geometry?history=1';
      const gmView = await json<SceneGeometry>(gm.request.get(privateGeometry), 200);
      expect(gmView.linkedSight).toEqual([{ tokenId: token.id, normalRangeCells: 64, speedFt, size: 'medium',
        profile: { edition, capabilities: [{ sense: 'normal' }, { sense: 'darkvision', rangeFt: darkvisionFeet }], blinded: false } }]);
      expect((await player.request.get(privateGeometry)).status()).toBe(403);
      expect((await player.request.get(base + '/lighting')).status()).toBe(403);
      if (scene.backgroundAssetId) expect((await player.request.get(`/api/assets/${scene.backgroundAssetId}`)).status()).toBe(404);

      // The visible marker and the secret token are near the same source.
      const placed = () => json<{ id: string }[]>(player.request.get(base + '/tokens'), 200);
      const reads = async () => (await placed()).map(({ id }) => id);
      await expect.poll(reads).toContain(marker.id);
      expect(await reads()).not.toContain(secret.id);
      expect(await player.request.get(base + '/fog').then(response => response.status())).toBe(200);
      if (process.env.NRI_P3_EVIDENCE === '1') {
        await player.screenshot({ path: info.outputPath('linked-darkvision.png') });
        await darkvision.scrollIntoViewIfNeeded();
        await gm.screenshot({ path: info.outputPath('linked-vision-controls.png') });
      }

      await darkvision.fill('0');
      await expect(gm.getByText('Manual override', { exact: true })).toBeVisible();
      await save();
      await expect.poll(reads).not.toContain(marker.id);
      await control(gm, 'Use character vision').click();
      await save();
      await expect.poll(reads).toContain(marker.id);
      await player.reload();
      await expect(player.locator('.live-status')).toHaveText('Live');
      expect(await reads()).toContain(marker.id);

      const characterPath = `${campaignPath}/characters/${approved.characterId}`;
      const { character } = await json<{ character: { revision: number } }>(gm.request.get(characterPath), 200);
      await json(gm.request.patch(characterPath + '/archive', { headers: key(), data: { expectedRevision: character.revision, archived: true } }), 200);
      await expect.poll(reads).not.toContain(marker.id);
      await expect(gm.getByText('Placement vision', { exact: true })).toBeVisible();
      expect(await reads()).toContain(token.id);
      expect(await reads()).not.toContain(secret.id);
    } finally { await Promise.all(contexts.map(context => context.close())); }
  });
}
