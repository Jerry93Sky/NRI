import { expect, type Page, type TestInfo } from '@playwright/test';
import type { MapProject } from '@nri/contracts/map-studio';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

class BuildingEditor {
  constructor(readonly page: Page) {}
  action(name: string) { return button(this.page, name).click(); }
  point(x: number, y: number) {
    return this.page.getByTestId('map-studio-canvas').evaluate((node, at) => {
      const matrix = (node as SVGSVGElement).getScreenCTM()!;
      const p = new DOMPoint(at.x, at.y).matrixTransform(matrix);
      return { x: p.x, y: p.y };
    }, { x, y });
  }
  async click(x: number, y: number) {
    const p = await this.point(x, y); await this.page.mouse.click(p.x, p.y);
  }
  async line(x: number, y: number, endX: number, endY: number) {
    const a = await this.point(x, y), b = await this.point(endX, endY);
    await this.page.mouse.move(a.x, a.y); await this.page.mouse.down();
    await this.page.mouse.move(b.x, b.y, { steps: 9 }); await this.page.mouse.up();
  }
  async artwork(name: string) {
    await this.page.getByRole('searchbox', { name: 'Find media' }).fill(name);
    await this.action('Use ' + name);
    await expect(button(this.page, name)).toHaveAttribute('aria-pressed', 'true');
  }
  async place(name: string, sites: [number, number][]) {
    await this.artwork(name);
    for (const [x, y] of sites) await this.click(x, y);
  }
  async save() {
    await expect.poll(async () => {
      const save = button(this.page, 'Save');
      if (await save.isEnabled()) await save.click();
      return this.page.locator('.map-editor-footer [role=status]').textContent();
    }).toContain('Saved');
  }
}

export async function buildTavern(gm: Page, info: TestInfo, evidence = false) {
  const tavernName = 'The Alder Lantern';
  const edit = new BuildingEditor(gm);
  await edit.action('New map');
  await gm.getByLabel('Map name', { exact: true }).fill(tavernName);
  await edit.action('Create map');
  await expect(gm.getByRole('heading', { name: tavernName, exact: true })).toBeVisible();
  const mapId = new URL(gm.url()).hash.split('/')[1]!;
  const projectURL = '/api/map-studio/projects/' + mapId;
  const project = async () => {
    const response = await gm.request.get(projectURL);
    expect(response.status()).toBe(200);
    return (await response.json() as { project: MapProject }).project;
  };
  expect((await project()).document.elements).toEqual([]);

  await edit.artwork('Weathered floorboards');
  await edit.action('Buildings and floors');
  await edit.action('Draw building');
  for (const [x, y] of [[192,144], [816,144], [816,624], [192,624]] as const) await edit.click(x, y);
  await edit.action('Finish contour');
  await gm.getByLabel('Building name', { exact: true }).fill('Alder Lantern Inn');
  await gm.getByLabel('Building name', { exact: true }).press('Tab');
  await edit.action('Door'); await edit.click(480, 624);
  await edit.action('Window'); await edit.click(192, 384);
  await edit.action('Window'); await edit.click(816, 480);

  await edit.action('Room'); await edit.line(576, 192, 768, 336);
  await edit.action('Room'); await edit.line(624, 384, 768, 528);
  await edit.action('Door'); await edit.click(576, 288); await edit.click(624, 432);
  await edit.place('Tavern table', [[336,336],[336,480],[432,336]]);
  await edit.place('Oak bench', [[288,336],[288,480],[432,288]]);
  await edit.place('Ale casks', [[672,432],[720,480]]);
  await edit.place('Oak alehouse counter', [[480,240]]);
  await edit.place('Smoke-blackened hearth', [[720,240]]);
  await edit.place('Brass lantern', [[336,240],[624,240],[720,432]]);
  await edit.action('Light'); await edit.click(336,240); await edit.click(672,240);
  if (evidence) await gm.screenshot({path: info.outputPath('tavern-floor-one.png')});

  await edit.action('Add floor');
  await expect(gm.getByRole('combobox', { name: 'Active floor', exact: true }).locator('option:checked')).toHaveText('Floor 2');
  await edit.action('Room'); await edit.line(240,192,384,384);
  await edit.action('Room'); await edit.line(576,192,768,384);
  await edit.action('Room'); await edit.line(576,432,768,576);
  await edit.action('Door'); await edit.click(384, 288); await edit.click(576, 288); await edit.click(576, 480);
  await edit.place('Linen bed', [[288,240],[672,240],[672,480]]);
  await edit.place('Oak bench', [[288,336],[720,336],[720,528]]);
  await edit.place('Brass lantern', [[480,336]]);
  await edit.action('Light'); await edit.click(480,336); await edit.click(672,528);
  if (evidence) await gm.screenshot({path: info.outputPath('tavern-floor-two.png')});

  await gm.getByRole('combobox', { name: 'Active floor', exact: true }).selectOption({ label: 'Ground floor' });
  await gm.locator('.map-building-panel summary').filter({ hasText: /^Stairs$/ }).click();
  await edit.action('Draw stairs to the next floor');
  await edit.click(480,432); await edit.click(480,432);
  await gm.locator('.map-building-panel summary').filter({ hasText: /^Roof$/ }).click();
  await edit.action('Build roof');
  await gm.getByRole('combobox', { name: 'Roof shape', exact: true }).selectOption('HIP');
  await edit.action('Undo');
  await expect(gm.getByRole('combobox', { name: 'Roof shape', exact: true })).toHaveValue('GABLE');
  await edit.action('Redo');
  await expect(gm.getByRole('combobox', { name: 'Roof shape', exact: true })).toHaveValue('HIP');
  await gm.getByRole('combobox', { name: 'Building', exact: true }).selectOption('');
  await edit.artwork('Packed cart road'); await edit.action('Road'); await edit.line(120,696,912,696);
  await edit.place('Broad oak', [[96,192],[912,192]]);
  await edit.place('Weeping willow', [[96,528],[912,528]]);
  await edit.place('Woodland boulders', [[96,96],[912,624]]);
  await edit.save();
  const finished = await project();
  const building = finished.document.buildings![0]!;
  expect(building).toMatchObject({ name: 'Alder Lantern Inn', roof: { profile: 'HIP' }, stairs: [{direction:'BOTH'}] });
  expect(building.floors).toHaveLength(2);
  const upperId = building.floors[1]!.id;
  expect(finished.document.elements.filter(item => item.floorId === upperId && item.kind === 'PROP')).toHaveLength(7);
  expect(finished.document.lighting.lights.filter(light => light.floorId === upperId)).toHaveLength(2);
  await gm.reload();
  await expect(gm.getByRole('heading', { name: tavernName, exact: true })).toBeVisible();
  expect((await project()).document).toEqual(finished.document);
  return { edit, project, projectURL, mapId };
}
