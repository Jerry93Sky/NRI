import { describe, expect, it } from 'vitest';
import {
  characterAbilityRollSchema, characterAbilityRollTotals, characterAdmissionViewSchema, characterDraftContentSchema,
  characterPageQuerySchema, createCharacterTemplateSchema,
  createNpcSchema, setCharacterOwnerSchema, updateCharacterSheetSchema, updateCharacterTemplateSchema,
} from '@nri/contracts/character-persistence';

const id = '7add7be2-0aa3-4868-9cc5-71ce8a41f401';
const pin = {
  packageId: 'everdoor.ember-guild', version: '1.0.0', formatVersion: 1, semanticsVersion: 1,
  digest: '9cca33646b4c38c9c55d0e3ed505bef4e707fdeca2046af84e866d365e07ffcc',
};
const state = { name: 'Warden', formId: 'guild-member', values: { resolve: 4 } };

describe('character persistence HTTP contracts', () => {
  it('keeps duplicate rolled totals and rejects a client-supplied dice packet', () => {
    const packet = [[6, 6, 6, 6], [1, 1, 1, 1], [5, 4, 3, 2], [5, 4, 3, 1], [3, 3, 2, 2], [3, 3, 2, 1]];
    expect(characterAbilityRollTotals(characterAbilityRollSchema.parse(packet))).toEqual([18, 3, 12, 12, 8, 8]);
    expect(characterAbilityRollSchema.safeParse([...packet.slice(0, 5), [6, 6, 6, 0]]).success).toBe(false);
    expect(characterDraftContentSchema.safeParse({ name: 'Rook', edition: '2014', step: 6, choices: {},
      profile: { biography: '', portrait: null, columns: 1 }, abilityRoll: packet }).success).toBe(false);
  });
  it('rejects server-owned fields and empty template patches', () => {
    expect(createCharacterTemplateSchema.safeParse({ ...state, pin }).success).toBe(true);
    expect(createCharacterTemplateSchema.safeParse({ ...state, pin, ownerUserId: id }).success).toBe(false);
    expect(createNpcSchema.safeParse({ ...state, pin }).success).toBe(false);
    expect(createNpcSchema.safeParse({ ...state, derived: {} }).success).toBe(false);
    expect(updateCharacterTemplateSchema.safeParse({ expectedRevision: 1 }).success).toBe(false);
    expect(updateCharacterTemplateSchema.safeParse({ expectedRevision: 1, values: {} }).success).toBe(true);
  });

  it('normalizes UUIDs and bounds positive revisions and pagination', () => {
    expect(setCharacterOwnerSchema.parse({ expectedRevision: 1, ownerUserId: id.toUpperCase() }).ownerUserId).toBe(id);
    expect(setCharacterOwnerSchema.safeParse({ expectedRevision: 0, ownerUserId: null }).success).toBe(false);
    expect(characterPageQuerySchema.parse({ cursor: id, limit: '100' })).toEqual({ cursor: id, limit: 100 });
    for (const limit of ['0', '101', '1.5', '1e2']) {
      expect(characterPageQuerySchema.safeParse({ limit }).success).toBe(false);
    }
  });

  it('accepts a partial sheet edit and rejects attempts to change server-owned fields', () => {
    expect(updateCharacterSheetSchema.parse({ expectedRevision: 7, name: ' New name ', values: { anchored: false } }))
      .toEqual({ expectedRevision: 7, name: 'New name', values: { anchored: false } });
    expect(updateCharacterSheetSchema.safeParse({ expectedRevision: 1, values: { station: '' } }).success).toBe(true);
    for (const patch of [
      { values: {} }, { values: { 'bad id': 3 } }, { values: { station: '\u0000' } },
      { name: 'Valid', formId: 'other' }, { name: 'Valid', pin }, { name: 'Valid', derived: {} },
      { name: 'Valid', ownerUserId: id }, { name: 'Valid', archivedAt: null },
    ]) {
      expect(updateCharacterSheetSchema.safeParse({ expectedRevision: 7, ...patch }).success).toBe(false);
    }
  });

  it('accepts Unicode names and rejects text PostgreSQL cannot store', () => {
    expect(createNpcSchema.safeParse({ ...state, name: 'Страж 🛡' }).success).toBe(true);
    expect(createNpcSchema.safeParse({ ...state, name: 'Bad\u0000name' }).success).toBe(false);
    expect(createNpcSchema.safeParse({ ...state, values: { station: '\ud800' } }).success).toBe(false);
  });

  it('allows an authorized historical admission projection without a character ID', () => {
    const now = new Date(0).toISOString();
    const view = characterAdmissionViewSchema.parse({
      ...state, id, campaignId: id, applicantUserId: id, originTemplateId: id, originTemplateRevision: 1, pin,
      status: 'APPROVED', revision: 2, decidedAt: now, decidedByUserId: id, decisionReason: 'APPROVED',
      createdAt: now, updatedAt: now,
    });
    expect(view).not.toHaveProperty('characterId');
  });
});
