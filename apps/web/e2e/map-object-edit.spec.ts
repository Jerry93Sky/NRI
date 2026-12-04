import { expect, test, type Page } from '@playwright/test';
import type { MapProject } from '@nri/contracts/map-studio';

test.use({ viewport: { width: 1600, height: 960 }, video: process.env.NRI_MAP_STUDIO_EVIDENCE === '1' ? 'on' : 'off' });

async function point(page: Page, x: number, y: number) {
  return page.getByTestId('map-studio-canvas').evaluate((node, coords) => {
    const p = new DOMPoint(coords.x, coords.y).matrixTransform((node as SVGSVGElement).getScreenCTM()!);
    return { x: p.x, y: p.y };
  }, { x, y });
}

test('Map advanced edits saved trees, shared selections and both projections', async ({ page }, info) => {
  const signup = await page.request.post('/api/auth/register', { data: {
    displayName: 'Map author', email: crypto.randomUUID() + '@example.test', password: 'map-playwright-test-only',
  } });
  expect(signup.status()).toBe(201);
  await page.goto('/#maps');
  const button = (name: string) => page.getByRole('button', { name, exact: true }).first();
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const number = async (label: string, value: string) => { await field(label).fill(value); await field(label).press('Tab'); };
  const saved = () => expect(page.locator('.map-editor-footer [role=status]')).toContainText('Saved');
  const capture = (name: string) => page.screenshot({path: info.outputPath(name + '.png')});
  await button('New map').click();
  await field('Map name').fill('Rowan crossing');
  await button('Create map').click();
  await button('Oak').click();
  const at = await point(page, 384, 288);
  await page.mouse.click(at.x, at.y);
  await saved();
  const endpoint = '/api/map-studio/projects/' + new URL(page.url()).hash.split('/')[1];
  const snapshot = async () => (await (await page.request.get(endpoint)).json()).project as MapProject;
  const initial = (await snapshot()).document.elements[0]!;
  expect(initial.kind).toBe('PROP');
  await page.reload();
  await button('Select').click();
  await page.mouse.click(at.x, at.y);
  await expect(field('Rotation')).toBeVisible();
  await field('Lock instance').check();await expect(field('Rotation')).toBeDisabled();
  await field('Lock instance').uncheck();
  await capture('01-selected-tree');
  const to = await point(page, 480, 384);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down(); await page.mouse.move(to.x, to.y, {steps: 6}); await page.mouse.up();
  await saved();
  const moved = (await snapshot()).document.elements[0]!;
  expect(moved).toMatchObject({id:initial.id,at:{x:480,y:384}});
  const handle = page.getByTestId('map-handle-width');
  const box = (await handle.boundingBox())!;
  const start = {x: box.x + box.width / 2, y: box.y + box.height / 2};
  await page.mouse.move(start.x, start.y); await page.mouse.down();
  await page.mouse.move(start.x + 42, start.y, {steps: 5}); await page.mouse.up();
  if (initial.kind === 'PROP') expect(Number(await field('Width').inputValue())).not.toBe(initial.width);
  await capture('02-resized-tree');
  await number('Width', '116'); await number('Rotation', '30');
  await field('Finish').selectOption('autumn');
  await capture('03-autumn-tree');
  await button('2.5D').click();
  await number('Height', '96'); await number('X', '510');
  await saved();
  let first = (await snapshot()).document.elements[0]!;
  expect(first).toMatchObject({id: initial.id, width: 116, rotation: 30, finish: 'autumn', elevation: 96, at: {x: 510}});
  await button('Duplicate').click();
  await field('Replace object').selectOption('pine');
  await saved();
  const objects = (await snapshot()).document.elements;
  expect(objects[0]).toEqual(first);
  expect(objects[1]).toMatchObject({kind:'PROP',asset:'pine'});
  expect(objects[1]!.id).not.toBe(initial.id);
  await field('Map objects').selectOption(objects.map(item => item.id));
  await capture('04-group-dimetric');
  await button('Group').click();
  await page.getByTestId('map-studio-canvas').press('ArrowRight');
  await number('Rotation','45');
  await saved();
  const grouped = (await snapshot()).document.elements;
  for (const [i,e] of grouped.entries()) {
    const source=objects[i]!;
    if (source.kind!=='PROP') throw new Error('Expected a tree');
    expect(e).toMatchObject({at:{x:source.at.x+1,y:source.at.y},groupId:grouped[0]!.groupId});
  }
  expect(grouped[0]!.groupId).toBeTruthy();
  await button('Duplicate').click();await saved();
  const copies=(await snapshot()).document.elements.slice(2);
  expect(copies).toHaveLength(2); expect(copies[0]!.groupId).not.toBe(grouped[0]!.groupId);
  await button('Delete').click();await saved();expect((await snapshot()).document.elements).toEqual(grouped);
  await field('Map objects').selectOption(grouped.map(item=>item.id));
  await button('Delete').click(); await button('Undo').click();
  await saved();
  expect((await snapshot()).document.elements).toHaveLength(2);
  await button('Redo').click();
  await saved(); expect((await snapshot()).document.elements).toHaveLength(0);
  await button('Undo').click(); await button('2D').click(); await saved();
  await page.reload(); await expect(button('2D')).toHaveAttribute('aria-pressed','true');
  first = (await snapshot()).document.elements[0]!;
  expect(first).toMatchObject({id: initial.id,kind:'PROP',finish:'autumn',rotation:45});
});
