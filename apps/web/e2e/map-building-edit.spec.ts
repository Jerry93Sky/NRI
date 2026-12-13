import { expect, test } from '@playwright/test';
import type { MapDocument, MapElement, MapProject } from '@nri/contracts/map-studio';

test('Map advanced personal prefabs preserve isolated identities and private lights across maps', async ({ page }, testInfo) => {
  const registered = await page.request.post('/api/auth/register', { data: {
    displayName: 'Prefab editor', email: crypto.randomUUID() + '@example.test', password: 'map-prefab-test-only',
  } });
  expect(registered.status()).toBe(201);
  const action = (name: string) => page.getByRole('button', { name, exact: true }).click();
  async function snapshot() {
    await expect(page.locator('.map-editor-footer [role=status]')).toContainText('Saved');
    const id = new URL(page.url()).hash.split('/')[1]!;
    return ((await (await page.request.get('/api/map-studio/projects/' + id)).json()).project as MapProject).document;
  }
  const canvas = page.getByTestId('map-studio-canvas');
  async function makeLightingPrivate() {
    await page.getByLabel('Active layer').selectOption('LIGHTING');
    const privacy = page.getByRole('checkbox', { name: 'GM only', exact: true });
    if (!await privacy.isVisible()) await page.getByText('Layer properties', { exact: true }).click();
    await privacy.check();
  }
  await page.goto('/#maps');
  await action('Use example: The Forgotten Clearing');
  const original = await snapshot();
  const tree = original.elements.find(e => e.kind === 'PROP' && e.asset === 'oak')!;
  const lamp = original.lighting.lights[0]!;
  await makeLightingPrivate();
  await page.getByLabel('Map objects', { exact: true }).selectOption([tree.id, lamp.id]);
  // Hold the original library snapshot until the new prefab is visible.
  let releaseSnapshot!: () => void;
  const gate = new Promise<void>(resolve => { releaseSnapshot = resolve; });
  let captured = false;
  await page.route('**/api/map-studio/projects', async route => {
    const response = await route.fetch();
    captured = true;
    await gate;
    await route.fulfill({ response });
  }, { times: 1 });
  await page.getByText('Personal prefabs', { exact: true }).click();
  await expect.poll(() => captured).toBe(true);
  await page.getByLabel('Prefab name').fill('Hidden beacon');
  await action('Save selection as prefab');
  await expect(page.getByText('Prefab saved', { exact: true })).toBeVisible();
  const sourceId = await page.getByLabel('Saved prefab', { exact: true }).inputValue();
  const originalList = page.waitForResponse(r => r.url().endsWith('/api/map-studio/projects') && r.request().method() === 'GET');
  releaseSnapshot();
  await (await originalList).finished();
  await snapshot();
  await expect(page.getByLabel('Saved prefab', { exact: true })).toHaveValue(sourceId);
  await canvas.focus(); await page.keyboard.press('Control+c');
  await page.locator('.map-editor-heading .back-link').click();
  await action('New map');
  await page.getByLabel('Map name').fill('Beacon crossing');
  await action('Create map');
  await snapshot();
  await canvas.focus(); await page.keyboard.press('Control+v');
  await expect(page.getByRole('alert')).toContainText('privacy and visibility');
  expect((await snapshot()).lighting.lights).toHaveLength(0);
  await page.getByText('Personal prefabs', { exact: true }).click();
  await page.getByLabel('Saved prefab', { exact: true }).selectOption(sourceId);
  await action('Place prefab');
  await expect(page.getByText('Click the map to place a copy.', { exact: true })).toBeVisible();
  await canvas.click({ position: { x: 310, y: 240 } });
  await expect(page.getByRole('alert')).toContainText('privacy and visibility');
  await makeLightingPrivate();
  await canvas.click({ position: { x: 340, y: 260 } });
  const inserted = await snapshot();
  expect(inserted.elements).toHaveLength(1);
  expect(inserted.lighting.lights).toHaveLength(1);
  const id = inserted.elements[0]!.id;
  expect(id).not.toBe(tree.id);
  await page.getByLabel('Map objects', { exact: true }).selectOption(id);
  await page.locator('.map-object-properties').getByLabel('Finish', { exact: true }).selectOption('frost');
  await snapshot();
  await page.screenshot({path: testInfo.outputPath('prefab-instance.png')});
  await action('Edit source');
  const prefab = await snapshot();
  expect(prefab.library?.prefab).toBe(true);
  expect(prefab.elements).toHaveLength(1);
  expect(prefab.lighting.lights[0]!.id).not.toBe(inserted.lighting.lights[0]!.id);
  const source = prefab.elements[0]!;
  expect(source.id).not.toBe(id);
  expect(source.id).not.toBe(tree.id);
  expect(source.kind === 'PROP' && source.finish).toBe('autumn');
  expect(prefab.layers.find(l => l.id === 'LIGHTING')?.private).toBe(true);
  await page.reload();
  await expect(page.getByRole('heading', { name:'Hidden beacon', exact:true })).toBeVisible();
});

test.use({ video: process.env.NRI_MAP_STUDIO_EVIDENCE === '1' ? 'on' : 'off' });

test('Map advanced building and terrain editing survives reload', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const result = await page.request.post('/api/auth/register', { data: {
    displayName: 'Map builder', email: crypto.randomUUID() + '@example.test', password: 'map-builder-test-only',
  } });
  expect(result.status()).toBe(201);
  await page.goto('/#maps');
  const action = (name: string) => page.getByRole('button', { name, exact: true }).click();
  await action('New map');
  await page.getByLabel('Map name').fill('Mill at Riverbend');
  await action('Create map');
  await expect(page.getByRole('heading', { name: 'Mill at Riverbend' })).toBeVisible();
  const endpoint = '/api/map-studio/projects/' + new URL(page.url()).hash.split('/')[1];
  async function save(): Promise<MapDocument> {
    const button = page.getByRole('button', { name: 'Save', exact: true });
    if (await button.isEnabled()) await button.click();
    await expect(page.locator('.map-editor-footer [role=status]')).toContainText('Saved');
    return ((await (await page.request.get(endpoint)).json()).project as MapProject).document;
  }
  async function point(x: number, y: number) {
    return page.getByTestId('map-studio-canvas').evaluate((node, at) => {
      const p = new DOMPoint(...at).matrixTransform((node as SVGSVGElement).getScreenCTM()!);
      return { x: p.x, y: p.y };
    }, [x, y]);
  }
  async function stroke(x: number, y: number, endX: number, endY: number) {
    const start = await point(x, y), end = await point(endX, endY);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 9 });
    await page.mouse.up();
  }
  const listing = page.getByLabel('Map objects', { exact: true });
  const properties = page.locator('.map-object-properties');
  const inspect = (id: string) => listing.selectOption(id);
  async function setNumber(field: string, value: number) {
    const input = properties.getByLabel(field, { exact: true });
    await input.fill(String(value));
    await input.press('Enter');
  }
  const capture = (name: string) => page.screenshot({ path: testInfo.outputPath(name + '.png') });

  await action('Room');
  await stroke(192, 192, 480, 384);
  const rectangle = await save();
  const rectangleFloor = rectangle.elements.find(e => e.kind === 'AREA')!;
  await inspect(rectangleFloor.id);
  await properties.getByText('Room partition', { exact:true }).click();
  await properties.getByRole('button', { name:'Split room in half' }).click();
  const divided = await save();
  const halves = divided.elements.filter(e => e.kind === 'AREA');
  expect(halves).toHaveLength(2);
  expect(divided.elements.filter(e => e.kind === 'BARRIER' && e.partition)).toHaveLength(1);
  await capture('partitioned-room');
  await action('Undo'); expect((await save()).elements).toEqual(rectangle.elements);
  await action('Redo');
  await inspect(halves[1]!.id);
  await properties.getByRole('button', { name:'Join rooms' }).click();
  expect((await save()).elements).toEqual(rectangle.elements);
  await action('Door');
  const doorPoint = await point(336, 384);
  await page.mouse.click(doorPoint.x, doorPoint.y);
  const initial = await save();
  const floor = initial.elements.find(e => e.kind === 'AREA')!;
  const door = initial.elements.find((e): e is Extract<MapElement,{ kind:'BARRIER' }> => e.kind === 'BARRIER' && e.obstacle.kind === 'DOOR')!;
  expect(door.roomId).toBe(floor.id);
  await inspect(floor.id);
  await setNumber('Room width', 336);
  await properties.getByLabel('Material', { exact: true }).selectOption('tile');
  await properties.getByRole('button', { name: 'Add room roof' }).click();
  const resized = await save();
  const roof = resized.elements.find(e => e.kind === 'PROP' && e.asset === 'roof')!;
  await inspect(roof.id);
  await properties.getByLabel('Finish').selectOption('terracotta');
  await inspect(initial.elements.find(e => e.kind === 'BARRIER' && e.obstacle.kind === 'WALL')!.id);
  await properties.getByLabel('Finish').selectOption('masonry');
  await setNumber('Height', 85);
  await capture('wall-edit');
  const wallId = await listing.inputValue();
  await properties.getByLabel('Split position (%)', { exact: true }).fill('40');
  await properties.getByRole('button', { name: 'Split wall', exact: true }).click();
  const splitIds = await listing.evaluate(node => Array.from((node as HTMLSelectElement).selectedOptions, o => o.value));
  expect(splitIds).toHaveLength(2);
  expect(splitIds).toContain(wallId);
  await properties.getByRole('button', { name: 'Join wall segments' }).click();
  await expect(listing).toHaveValues([wallId]);
  await action('Undo');
  expect((await save()).elements.filter(e => splitIds.includes(e.id))).toHaveLength(2);
  await action('Redo');
  expect((await save()).elements.filter(e => splitIds.includes(e.id))).toHaveLength(1);
  await inspect(door.id);
  await setNumber('X', 350);
  await setNumber('Opening width', 64);
  await capture('door-edit');
  await properties.getByRole('button', { name: 'Replace with window' }).click();
  await properties.getByLabel('Secret opening', { exact: true }).check();
  await properties.getByLabel('Block passage', { exact: true }).uncheck();
  await properties.getByRole('button', { name: 'Apply opening change' }).click();
  const window = (await save()).elements.find((e): e is typeof door => e.id === door.id)!;
  expect(window.obstacle).toMatchObject({ kind: 'WINDOW', doorState: null, blocksMovement: false, blocksVision: false, visibility: 'SECRET' });
  await properties.getByRole('button', { name: 'Replace with door' }).click();
  await properties.getByLabel('Block passage', { exact: true }).check();
  await properties.getByLabel('Initial door state').selectOption('LOCKED');
  await capture('opening-conversion');
  await properties.getByRole('button', { name: 'Apply opening change' }).click();
  const edited = await save();
  const editedDoor = edited.elements.find((e): e is typeof door => e.id === door.id)!;
  expect(editedDoor.obstacle).toMatchObject({ kind: 'DOOR', doorState: 'LOCKED', visibility: 'SECRET', blocksMovement: true });
  expect(Math.abs(editedDoor.obstacle.start.x - editedDoor.obstacle.end.x)).toBeCloseTo(64, 2);
  expect((editedDoor.obstacle.start.x + editedDoor.obstacle.end.x) / 2).toBeCloseTo(350, 2);
  await properties.getByRole('button', { name: 'Delete' }).click();
  const deleted = await save();
  expect(deleted.elements.some(e => e.id === door.id)).toBe(false);
  expect(deleted.elements.some(e => e.kind === 'BARRIER' && e.obstacle.kind === 'WALL' &&
    e.obstacle.start.x === editedDoor.obstacle.start.x && e.obstacle.end.x === editedDoor.obstacle.end.x)).toBe(true);
  await action('Undo');
  await inspect(floor.id);
  const x = Number(await properties.getByLabel('X', { exact: true }).inputValue());
  await setNumber('X', x + 24);
  const shifted = await save();
  const shiftedDoor = shifted.elements.find((e): e is typeof door => e.id === door.id)!;
  expect(shiftedDoor.obstacle.start.x).toBeCloseTo(editedDoor.obstacle.start.x + 24);
  await capture('building-edit');

  await action('Brush');
  await stroke(120, 560, 500, 600);
  await action('Erase');
  await stroke(310, 545, 310, 625);
  await action('Road');
  await stroke(70, 90, 800, 115);
  await action('Water');
  await stroke(670, 145, 710, 680);
  const terrain = await save();
  const brush = terrain.elements.filter(e => e.kind === 'STROKE');
  expect(brush).toHaveLength(2);
  expect(brush[0]!.points.at(-1)!.x).toBeLessThan(brush[1]!.points[0]!.x);
  const road = terrain.elements.find(e => e.kind === 'PATH' && e.layer === 'ROADS')!;
  await inspect(road.id);
  await properties.getByLabel('Material', { exact: true }).selectOption('gravel');
  await setNumber('Width', 58);
  await properties.getByLabel('Control point').selectOption('2');
  await setNumber('Point Y', 140);
  await capture('road-edit');
  const water = terrain.elements.find(e => e.kind === 'PATH' && e.layer === 'WATER')!;
  await inspect(water.id);
  await properties.getByLabel('Control point').selectOption('3');
  await setNumber('Point X', 630);
  await capture('river-edit');
  await save();
  await page.reload();
  await expect(listing).toBeVisible();
  await inspect(water.id);
  await properties.getByLabel('Control point').selectOption('3');
  await expect(properties.getByLabel('Point X', { exact: true })).toHaveValue('630');
  await inspect(road.id);
  await expect(properties.getByLabel('Width', { exact: true })).toHaveValue('58');
  await expect(properties.getByLabel('Material', { exact: true })).toHaveValue('gravel');
  await inspect(roof.id);
  await expect(properties.getByLabel('Finish')).toHaveValue('terracotta');
  await action('Polygon room');
  for (const [x, y] of [[672,240], [816,192], [912,240], [864,384], [720,384]]) {
    const p = await point(x!, y!); await page.mouse.click(p.x, p.y);
  }
  await action('Finish room');
  await properties.getByLabel('Control point').selectOption('0');
  await setNumber('Point X', 650);
  const marker = page.locator('[data-handle="point-2"]');
  const box = (await marker.boundingBox())!;
  const end = await point(960, 288);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down(); await page.mouse.move(end.x, end.y, { steps: 5 }); await page.mouse.up();
  const finished = await save();
  const polygon = finished.elements.find(e => e.kind === 'AREA' && e.points.length === 5);
  expect(polygon?.kind).toBe('AREA');
  if (polygon?.kind !== 'AREA') throw new Error('Missing polygon room');
  expect(polygon.points[0]?.x).toBe(650);
  expect(polygon.points[2]).toEqual({ x: 960, y: 288 });
  const perimeter = finished.elements.filter((e): e is typeof door => e.kind === 'BARRIER' && e.roomId === polygon.id);
  for (const [i, p] of polygon.points.entries()) {
    expect(perimeter.some(w => w.obstacle.start.x === p.x && w.obstacle.start.y === p.y &&
      w.obstacle.end.x === polygon.points[(i + 1) % 5]!.x && w.obstacle.end.y === polygon.points[(i + 1) % 5]!.y)).toBe(true);
  }
  await capture('polygon-room');
});
