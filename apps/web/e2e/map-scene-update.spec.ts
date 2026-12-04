import { expect, test, type APIRequestContext } from '@playwright/test';
import type { PublicSceneObject } from '@nri/contracts';
import { newMap, type MapDocument, type MapProject } from '@nri/contracts/map-studio';

const library = '/api/map-studio/projects';
// Two ordinary two-pixel lossless WebP fixtures.
const visibleImage = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAUAAAAfQu4p0pv+BiOh/AAA=';
const hiddenImage = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAUAAAAfQmWY2s/+BiOh/AAA=';

async function register(client: APIRequestContext, displayName: string) {
  const response = await client.post('/api/auth/register', { data: {
    displayName, email: crypto.randomUUID() + '@example.test', password: 'map-playwright-test-only',
  } });
  expect(response.status()).toBe(201);
  return (await response.json()).user.id as string;
}

test('Map advanced preserves game state and private artwork through a revision-checked scene update', async ({ request: owner, playwright, baseURL }) => {
  const player = await playwright.request.newContext({ baseURL });
  const otherGuide = await playwright.request.newContext({ baseURL });
  try {
    await register(owner, 'Source map author');
    const campaign = await owner.post('/api/campaigns', { data: { title: 'Map revisions', description: '' } });
    expect(campaign.status()).toBe(201);
    const campaignId = (await campaign.json()).campaign.id as string;
    const campaignPath = '/api/campaigns/' + campaignId;
    const invitation = await owner.post('/api/invitations', { data: { campaignId } });
    const joinPath = '/api/invitations/' + encodeURIComponent((await invitation.json()).invitation) + '/accept';
    const doc = newMap('Cairn overlook', 256, 256);
    const publicId = crypto.randomUUID(), privateId = crypto.randomUUID();
    doc.resources = [
      { id: publicId, kind: 'PROP', name: 'Author catalog label', top: visibleImage, width: 30, depth: 30, elevation: 25, rights: 'OWNED' },
      { id: privateId, kind: 'PROP', name: 'Private clue', top: hiddenImage, width: 30, depth: 30, elevation: 25, rights: 'OWNED' },
    ];
    const tree = { id: crypto.randomUUID(), kind: 'PROP', layer: 'NATURE', asset: 'oak', at: { x: 70, y: 70 }, width: 30, depth: 30, elevation: 25, rotation: 0, order: 0 } as const;
    const clue = { ...tree, id: crypto.randomUUID(), asset: 'chest', layer: 'HIDDEN', resourceId: privateId } as const;
    doc.elements = [tree, clue];
    const projectResponse = await owner.post(library, { data: doc });
    expect(projectResponse.status()).toBe(201);
    const project = (await projectResponse.json()).project as MapProject;
    const path = library + '/' + project.id;
    const createScene = await owner.post(path + '/publish', { data: { campaignId, revision: 1, projection: 'DIMETRIC', requestId: crypto.randomUUID() } });
    expect(createScene.status()).toBe(201);
    const sceneId = (await createScene.json()).sceneId as string;
    const scene = '/api/scenes/' + sceneId;
    const list = path + '/publications';
    const link = list + '/' + sceneId;
    const metadata = async () => {
      const { rows } = await (await owner.get(list)).json();
      expect(rows).toHaveLength(1);
      return rows[0] as { revision: number; version: number; active: boolean; title: string };
    };
    const version = (await metadata()).version;
    const update = { from: 1, to: 2, version };
    expect((await player.put(link, { data: update })).status()).toBe(401);
    const playerId = await register(player, 'Campaign player');
    const otherId = await register(otherGuide, 'Other guide');
    for (const client of [player, otherGuide]) expect((await client.post(joinPath)).status()).toBe(200);
    expect((await owner.post(campaignPath + '/members/' + otherId + '/role', { data: { role: 'GM' } })).status()).toBe(200);
    expect((await player.put(link, { data: update })).status()).toBe(403);
    expect((await otherGuide.put(link, { data: update })).status()).toBe(404);
    for (const client of [player, otherGuide]) {
      expect((await client.get(list)).status()).toBe(404);
      expect((await client.get(path + '/revisions/1')).status()).toBe(404);
    }

    const token = await owner.post('/api/tokens', { data: { sceneId, name: 'Cairn sentinel', x: 2, y: 3 } });
    expect(token.status()).toBe(201);
    const tokenId = (await token.json()).token.id as string;
    expect((await owner.post('/api/tokens/' + tokenId + '/owner', { data: { ownerUserId: playerId } })).status()).toBe(200);
    const getGameState = async () => ({
      tokens: await (await owner.get(scene + '/tokens')).json(), geometry: await (await owner.get(scene + '/geometry')).json(),
    });
    const getObjects = async () => (await (await owner.get(scene + '/objects')).json()) as PublicSceneObject[];
    const initialState = await getGameState();
    expect(initialState.tokens).toContainEqual(expect.objectContaining({ id: tokenId, ownerUserId: playerId }));
    const originals = await getObjects();
    const originalTree = originals.find(o => o.mapAppearance?.asset === 'oak')!;
    const originalClue = originals.find(o => o.mapAppearance?.asset === 'chest')!;
    expect(originalClue.mapAppearance?.image).toBe(hiddenImage);
    const revised: MapDocument = { ...doc, title: 'Cairn in winter', elements: [{ ...tree, flipX: true, opacity: .7, resourceId: publicId }, clue] };
    const save = async (revision: number, document: MapDocument) =>
      expect((await owner.put(path, { data: { revision, document } })).status()).toBe(200);
    await save(1, revised);
    expect((await owner.put(link, { data: { ...update, version: version + 1 } })).status()).toBe(409);
    expect((await metadata()).revision).toBe(1);
    expect(await getObjects()).toEqual(originals);
    const apply = () => owner.put(link, { data: update });
    expect((await apply()).status()).toBe(200);
    const applied = await metadata();
    expect(applied).toMatchObject({ title: revised.title, revision: 2, version: version + 1 });
    const appliedObjects = await getObjects();
    expect(appliedObjects.find(o => o.id === originalTree.id)).toMatchObject({
      x: originalTree.x, y: originalTree.y, opacity: .7, version: originalTree.version + 1,
      mapAppearance: { asset: 'oak', flipX: true, image: visibleImage },
    });
    expect(appliedObjects.find(o => o.id === originalClue.id)).toEqual(originalClue);
    expect((await apply()).status()).toBe(200);
    expect(await metadata()).toEqual(applied);
    expect(await getObjects()).toEqual(appliedObjects);
    expect(await getGameState()).toEqual(initialState);

    await save(2, { ...revised, ground: 'snow' });
    expect((await owner.put(link, { data: { from: 2, to: 3, version: applied.version } })).status()).toBe(409);
    expect(await metadata()).toEqual(applied);
    await save(3, { ...revised, title: 'Next session' });
    expect((await owner.put(scene + '/activate', { data: { expectedVersion: applied.version } })).status()).toBe(200);
    const active = await metadata();
    expect(active.active).toBe(true);
    expect((await owner.put(link, { data: { from: 2, to: 4, version: active.version } })).status()).toBe(409);
    expect(await metadata()).toEqual(active);
    expect(await getObjects()).toEqual(appliedObjects);
    expect(await getGameState()).toEqual(initialState);
    const visible = await player.get(scene + '/objects');
    expect(visible.status()).toBe(200);
    const audience = await visible.json() as PublicSceneObject[];
    expect(audience.map(o => o.id)).toContain(originalTree.id);
    expect(audience.map(o => o.id)).not.toContain(originalClue.id);
    const payload = JSON.stringify(audience);
    expect(payload).toContain(visibleImage);
    for (const privateValue of [hiddenImage, clue.id, privateId, tree.id, publicId, 'Private clue', 'Author catalog label', 'sourceElementId']) {
      expect(payload).not.toContain(privateValue);
    }
  } finally {
    await player.dispose();
    await otherGuide.dispose();
  }
});
