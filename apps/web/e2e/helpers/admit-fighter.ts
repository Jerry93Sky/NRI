import { expect, type Page, type APIRequestContext } from '@playwright/test';

async function write<T>(request: APIRequestContext, url: string, method: 'POST' | 'PUT', status: number, data?: unknown) {
  const response = await request.fetch(url, { method, headers: { 'Idempotency-Key': crypto.randomUUID() }, data });
  expect(response.status(), url).toBe(status);
  return await response.json() as T;
}

export async function admitFighter(page: Page, player: Page, campaignPath: string, edition: '2014' | '2024', packageVersion: string) {
  const name = 'Rowan Flint';
  const revised = edition === '2024';
  const drafts = '/api/character-creation-drafts';
  const draft = await write<{ id: string; revision: number }>(player.request, drafts, 'POST', 201, {
    name, edition, packageVersion: packageVersion, step: 13,
    profile: { biography: '', portrait: null, columns: 1 },
    choices: {
      classId: 'fighter', originId: 'human', backgroundId: revised ? 'soldier' : 'acolyte',
      method: 'standard-array', strength: 15, dexterity: 13, constitution: 14, intelligence: 8, wisdom: 12, charisma: 10,
      classSkills: revised ? ['insight', 'history'] : ['athletics', 'history'], equipment: 'kit',
      ...(revised && { speciesSkill: 'arcana', 'increase-strength': 2, 'increase-constitution': 1 }),
    },
  });
  const { template } = await write<{ template: { id: string; revision: number } }>(
    player.request, `${drafts}/${draft.id}/finish`, 'POST', 201, { expectedRevision: draft.revision },
  );
  const { admission } = await write<{ admission: { id: string; revision: number } }>(
    player.request, campaignPath + '/character-admissions', 'POST', 201,
    { templateId: template.id, expectedTemplateRevision: template.revision },
  );
  const { admission: approved } = await write<{ admission: { characterId: string } }>(
    page.request, campaignPath + '/character-admissions/' + admission.id + '/decision', 'POST', 200,
    { expectedRevision: admission.revision, decision: 'APPROVE' },
  );
  const sheet = campaignPath + '/characters/' + approved.characterId;
  return { name, revised, template, admission, sheet, characterId: approved.characterId };
}
