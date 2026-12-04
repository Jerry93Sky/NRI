import { expect, type Page } from '@playwright/test';
import type { CharacterPackagePin } from '@nri/contracts/characters';
import { rulesetPublishedSchema } from '@nri/contracts/rule-http';

export type Tutorial = {
  name: string;
  packageId: string;
  actionId: string;
  resourceId: string;
  formId: string;
  pin: CharacterPackagePin;
  rulesetId: string;
};
export async function authorTutorial(
  page: Page,
  name = 'Wayfarers of the Beacon ' + crypto.randomUUID().slice(0, 8),
  capture: (page: Page, key: string) => Promise<void> = async () => {}
): Promise<Tutorial> {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Ruleset Library').click();
  await expect(page.getByRole('heading', { name: 'Ruleset Library', exact: true })).toBeVisible();
  await expect(button('New system')).toBeEnabled();
  await capture(page, '01-library');
  await button('New system').click();
  const dialog = page.getByRole('dialog', { name: 'New system' });
  await dialog.getByLabel('System name', { exact: true }).fill(name);
  await dialog.getByLabel('Author', { exact: true }).fill('Beacon Cartographers');
  await dialog.getByLabel('First character form', { exact: true }).fill('Beacon keeper');
  await capture(page, '02-create-system');
  await dialog.getByRole('button', { name: 'Create system' }).click();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  return completeBlankTutorial(page, name, capture);
}

export async function completeBlankTutorial(
  page: Page,
  name: string,
  capture: (page: Page, key: string) => Promise<void> = async () => {}
): Promise<Tutorial> {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const tab = (name: string) =>
    page
      .getByRole('navigation', { name: 'Studio sections' })
      .getByRole('button', { name, exact: true })
      .click();
  async function addField(type: string, label: string) {
    await field('Field type').selectOption(type);
    await button('Add field').click();
    await field('Field name').fill(label);
  }
  await tab('Forms & fields');
  await field('Field name').fill('Wits');
  await field('Initial value').fill('3');
  await addField('skill', 'Trailcraft');
  await field('Initial value').fill('2');
  await capture(page, '03-fields');
  await addField('resource', 'Lantern oil');
  await field('Maximum').fill('12');
  await field('Initial value').fill('6');
  await capture(page, '04-resources');

  await addField('derived', 'Wayfinding');
  const formula = page.getByRole('group', { name: 'Calculated formula', exact: true });
  await formula.getByLabel('Calculated formula · block', { exact: true }).selectOption('add');
  await formula.getByLabel('Operand 1 · block', { exact: true }).selectOption('field');
  await formula.getByLabel('Operand 2 · block', { exact: true }).selectOption('field');
  await formula.getByLabel('Field reference', { exact: true }).nth(0).selectOption({ label: 'Wits' });
  await formula.getByLabel('Field reference', { exact: true }).nth(1).selectOption({ label: 'Trailcraft' });
  await expect(formula.locator('output')).toHaveText('(Wits + Trailcraft)');
  await capture(page, '05-formula');

  await tab('States');
  await button('Add state').click();
  await field('State name').fill('Beacon lit');
  await field('Description').fill('The keeper has lit the lamp for the next traveller.');
  await field('Symbol').selectOption('flame');
  await capture(page, '07-states');

  await tab('Actions');
  await button('Add action').click();
  await field('Action name').fill('Light the beacon');
  await field('Description').fill('Spend one measure of lantern oil and test your wayfinding.');
  await button('Add cost').click();
  await field('Cost resource').selectOption({ label: 'Lantern oil' });
  const check = page.getByRole('group', { name: 'Check formula', exact: true });
  await check.getByLabel('Check formula · block', { exact: true }).selectOption('add');
  await check.getByLabel('Operand 1 · block', { exact: true }).selectOption('dice');
  await check.getByLabel('Operand 2 · block', { exact: true }).selectOption('field');
  await check.getByLabel('Field reference', { exact: true }).selectOption({ label: 'Wayfinding' });
  const success = page.locator('details.rules-outcome').first();
  await success.getByRole('button', { name: 'Add effect' }).click();
  await success.getByLabel('Effect type', { exact: true }).selectOption('addState');
  await success.getByLabel('State', { exact: true }).selectOption({ label: 'Beacon lit' });
  await expect(page.getByText('Ready to test', { exact: true })).toBeVisible();
  await capture(page, '06-actions');

  await tab('Sheet layout');
  await button('Add group').click();
  await field('Group name').fill('Navigation');
  await field('Sheet text').fill('Chart the beacon routes.');
  const wits = page.locator('.rules-layout-row').filter({ has: page.getByText('Wits', { exact: true }) });
  await wits.getByLabel('Group', { exact: true }).selectOption({ label: 'Navigation' });
  await wits.getByLabel('Display', { exact: true }).selectOption('expanded');
  await capture(page, '08-layout');
  await button('Preview sheet').click();
  const sheet = page.getByRole('dialog', { name: 'Beacon keeper' });
  await expect(sheet.getByText('Navigation', { exact: true })).toBeVisible();
  await expect(sheet.getByText('Wayfinding', { exact: false }).first()).toBeVisible();
  await capture(page, '09-preview');
  await sheet.getByLabel('Compact view', { exact: true }).check();
  await expect(sheet.getByText('Wits', { exact: true })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Close preview' }).click();

  await tab('Sandbox');
  await field('Replay seed').fill('42');
  await button('Run check').click();
  const result = page.locator('.rules-result output');
  await expect(result).toBeVisible();
  const score = await result.innerText();
  await expect(field('Lantern oil')).toHaveValue('5');
  await page.getByText('Calculation trace', { exact: true }).click();
  await capture(page, '10-sandbox');
  await button('Replay check').click();
  await expect(result).toHaveText(score);
  await expect(field('Lantern oil')).toHaveValue('5');
  await field('Trials').fill('100');
  await button('Run simulation').click();
  await expect(page.getByRole('region', { name: 'Simulation results' })).toContainText('100');
  await capture(page, '11-simulation');

  await tab('Forms & fields');
  await button('Wayfinding').click();
  await formula.getByLabel('Field reference', { exact: true }).nth(1).selectOption({ label: 'Wayfinding' });
  await expect(page.locator('.rules-diagnostics')).toContainText(/Cycle/i);
  await formula.getByLabel('Field reference', { exact: true }).nth(1).selectOption({ label: 'Trailcraft' });
  await expect(page.getByText('Ready to test', { exact: true })).toBeVisible();
  await button('Save draft').click();
  await expect(button('Save draft')).toBeDisabled();

  await tab('Versions');
  const published = page.waitForResponse(
    (r) => r.request().method() === 'POST' && /\/api\/rulesets\/[^/]+\/publish$/.test(r.url())
  );
  await button('Publish version').click();
  const response = await published;
  expect(response.status()).toBe(201);
  const { pin, ruleset } = rulesetPublishedSchema.parse(await response.json());
  await expect(page.getByText('Version published · ' + pin.version, { exact: true })).toBeVisible();
  await capture(page, '12-publish');
  const definition = ruleset.definition,
    action = definition.actions.find((a) => a.label === 'Light the beacon')!;
  return {
    name,
    packageId: pin.packageId,
    pin,
    rulesetId: ruleset.id,
    actionId: action.id,
    resourceId: action.costs[0]!.fieldId,
    formId: action.formId,
  };
}

export async function publishTutorialSuccessor(page: Page, tutorial: Tutorial): Promise<CharacterPackagePin> {
  const versions = page
    .getByRole('navigation', { name: 'Studio sections' })
    .getByRole('button', { name: 'Versions', exact: true });
  await versions.click();
  await page.getByRole('button', { name: 'New version', exact: true }).click();
  await page.getByLabel('Description', { exact: true }).fill('Second edition of the beacon routes.');
  await versions.click();
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/' + tutorial.rulesetId + '/publish') && r.request().method() === 'POST'
  );
  await page.getByRole('button', { name: 'Publish version', exact: true }).click();
  const published = await response;
  expect(published.status()).toBe(201);
  const { pin } = rulesetPublishedSchema.parse(await published.json());
  expect(pin.version).not.toBe(tutorial.pin.version);
  expect(pin.packageId).toBe(tutorial.packageId);
  return pin;
}
