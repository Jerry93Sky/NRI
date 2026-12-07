import { describe, expect, it } from 'vitest';
import { dndLevelOneFeatureOptions, dndLevelOneMagic, dndLevelOneOptions } from '@nri/contracts/dnd-level-one';
import { dndExpandedLevelOneVersion } from '@nri/contracts/dnd';
import type { RuleRun } from '@nri/contracts/rule-http';
import { dndActionName, dndCatalogueText, dndEquipmentText, dndOptionName, dndRunSummary } from './dndPresentationCopy';

describe('D&D Russian presentation', () => {
  it('covers the labelled choices of both built-in first-level catalogues', () => {
    for (const edition of ['2014', '2024'] as const) {
      const version = dndExpandedLevelOneVersion;
      const catalogue = dndLevelOneOptions(edition, version);
      const list: { id: string; label: string }[] = [...catalogue.classes, ...catalogue.origins, ...catalogue.backgrounds];
      for (const role of catalogue.classes) {
        const magic = dndLevelOneMagic(edition, role.id, version);
        list.push(...[...magic.cantrips, ...magic.spells, ...dndLevelOneFeatureOptions(edition, role.id, version)]);
      }
      expect(list.filter(item => dndOptionName(item.id, item.label, true) === item.label).map(item => item.id)).toEqual([]);
    }
  });

  it('localizes a ready attack, a rest and a stored roll without editing its receipt', () => {
    const summary = 'Proficient weapon attack · Strength · Dagger · D20=15 · 19 · Hit';
    const run = { actionId: 'weapon-attack-strength', label: 'Proficient weapon attack · Strength', summary,
      pin: { packageId: 'everdoor.dnd-2014' } } as RuleRun;
    expect(dndActionName(run.actionId, 'Dagger · ' + run.label, true)).toBe('Кинжал · Атака оружием · Сила');
    expect(dndActionName('spend-hit-die-d6', 'Short Rest · D6', true)).toBe('Короткий отдых · к6');
    expect(dndRunSummary(run, true)).toBe('Атака оружием · Сила · Кинжал · к20=15 · 19 · Попадание');
    expect(run.summary).toBe(summary);
    expect(dndRunSummary({ ...run, pin: { ...run.pin, packageId: 'example.homebrew' } }, true)).toBe(summary);
  });

  it('preserves authored item text and internal identifiers', () => {
    expect(dndEquipmentText('Dagger', 'Campaign-specific item', true)).toEqual({ title: 'Dagger', description: 'Campaign-specific item' });
    expect(dndEquipmentText('Dagger', 'Simple melee. 1d4 piercing, finesse, light, thrown 20/60 ft.', true).title).toBe('Кинжал');
    expect(dndOptionName('homebrew-lute', 'My character’s lute', true)).toBe('My character’s lute');
    expect(dndCatalogueText('55 GP for starting equipment', true)).toBe('55 зм на стартовое снаряжение');
  });
});
