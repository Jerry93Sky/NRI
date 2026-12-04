import { describe, expect, it } from 'vitest';
import { characterDiagnosticSchema, characterLimits, type CharacterField } from '@nri/contracts/characters';
import {
  emberGuild, emberGuildExample, loadBuiltInCharacterPackages, tideSurvey, tideSurveyExample,
} from './builtInPackages.js';
import { compileCharacterCatalog, compileCharacterPackage } from './rules.js';

function unwrap<T>(result: { ok: true; value: T } | { ok: false; diagnostics: unknown }): T {
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

function derivedField(id: string, ...refs: string[]): CharacterField {
  return {
    id, label: id, kind: 'derived', edit: 'readonly', min: -100, max: 100,
    formula: { op: 'sum', args: refs.map((fieldId) => ({ fieldId })) },
  };
}

function withFields(fields: unknown[]) {
  return { ...emberGuild, forms: [{ ...emberGuild.forms[0]!, fields }] };
}

describe('built-in character packages', () => {
  it('loads both exact releases and evaluates structurally different sheets', () => {
    const catalog = unwrap(loadBuiltInCharacterPackages());
    const guild = catalog.get(emberGuild.packageId, emberGuild.version)!;
    const survey = catalog.get(tideSurvey.packageId, tideSurvey.version)!;
    expect(unwrap(guild.evaluate(emberGuildExample)).derived).toEqual({ ward: 7 });
    expect(unwrap(survey.evaluate(tideSurveyExample)).derived).toEqual({ balance: 3, margin: 2 });
    expect(catalog.get(tideSurvey.packageId, '2.0.0')).toBeUndefined();
  });

  it('resolves both released packages by independently pinned digests', () => {
    const catalog = unwrap(loadBuiltInCharacterPackages());
    const releases = [
      ['everdoor.ember-guild', '9cca33646b4c38c9c55d0e3ed505bef4e707fdeca2046af84e866d365e07ffcc'],
      ['everdoor.tide-survey', 'ffb46f6c9441c16984b2a5bf9f4974ebaae0d90b2758fef44f2c1360775dc284'],
    ] as const;
    for (const [packageId, digest] of releases) {
      const pin = { packageId, version: '1.0.0', formatVersion: 1, semanticsVersion: 1, digest };
      expect(unwrap(catalog.resolvePin(pin)).pin).toEqual(pin);
    }
  });

  it.each([
    [{ packageId: 'everdoor.unknown' }, 'UNKNOWN_REFERENCE', ['pin']],
    [{ version: '2.0.0' }, 'UNKNOWN_REFERENCE', ['pin']],
    [{ formatVersion: 3 }, 'INVALID_SHAPE', ['pin', 'formatVersion']],
    [{ formatVersion: 2 }, 'INVALID_SHAPE', ['pin', 'semanticsVersion']],
    [{ formatVersion: 2, semanticsVersion: 2 }, 'INVALID_VALUE', ['pin', 'formatVersion']],
    [{ semanticsVersion: 2 }, 'INVALID_SHAPE', ['pin', 'semanticsVersion']],
    [{ digest: '0'.repeat(64) }, 'DIGEST_MISMATCH', ['pin', 'digest']],
    [{ digest: undefined }, 'INVALID_SHAPE', ['pin', 'digest']],
  ])('rejects a changed pin without falling back (%j)', (change, code, path) => {
    const catalog = unwrap(loadBuiltInCharacterPackages());
    const { pin } = catalog.get(emberGuild.packageId, emberGuild.version)!;
    expect(catalog.resolvePin({ ...pin, ...change })).toEqual({ ok: false, diagnostics: [{ code, path }] });
  });

  it('isolates nested definition reads from evaluation, subsequent reads and the pin', () => {
    const catalog = unwrap(loadBuiltInCharacterPackages());
    const entry = catalog.get(emberGuild.packageId, emberGuild.version)!;
    const pin = { ...entry.pin };
    const expected = entry.getDefinition();
    const definition = entry.getDefinition();
    const form = entry.getForm('guild-member')!;
    expect(form).toEqual(expected.forms[0]);
    expect(entry.getForm('missing')).toBeUndefined();
    definition.forms[0]!.equipmentSlots[0]!.label = 'Changed';
    const choice = form.fields.find((field) => 'options' in field)!;
    choice.options[0]!.id = 'changed';
    const derived = form.fields.find((field) => field.kind === 'derived')!;
    derived.formula.args[0] = { literal: 0 };
    expect(entry.getDefinition()).toEqual(expected);
    expect(entry.getForm('guild-member')).toEqual(expected.forms[0]);
    expect(unwrap(entry.evaluate(emberGuildExample)).derived).toEqual({ ward: 7 });
    expect(unwrap(catalog.resolvePin(pin)).pin).toEqual(pin);
  });

  it('caps diagnostics for a state with many invalid values', () => {
    const entry = unwrap(compileCharacterPackage(emberGuild));
    const values = Object.fromEntries(Array.from({ length: 256 }, (_, index) => ['field-' + index, null]));
    const result = entry.evaluate({ formId: 'guild-member', values });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Invalid state was accepted');
    expect(result.diagnostics).toHaveLength(16);
    expect(result.diagnostics[0]).toEqual({ code: 'INVALID_SHAPE', path: ['values', 'field-0'] });
    expect(result.diagnostics.every((item) => characterDiagnosticSchema.safeParse(item).success)).toBe(true);
  });

  it('checks state values against resource ranges and rejects attempted derived writes', () => {
    const guild = unwrap(compileCharacterPackage(emberGuild));
    expect(guild.evaluate({ ...emberGuildExample, values: { ...emberGuildExample.values, embers: 13 } }))
      .toEqual({ ok: false, diagnostics: [{ code: 'INVALID_VALUE', path: ['values', 'embers'] }] });
    expect(guild.evaluate({ ...emberGuildExample, values: { ...emberGuildExample.values, ward: 3 } }))
      .toMatchObject({ ok: false, diagnostics: [{ code: 'UNKNOWN_FIELD' }] });
    expect(guild.evaluate({ ...emberGuildExample, values: {} }))
      .toMatchObject({ ok: false, diagnostics: [{ code: 'MISSING_VALUE' }] });
  });

  it('validates custom values and rejects a derived result outside its declared range', () => {
    const survey = unwrap(compileCharacterPackage(tideSurvey));
    expect(survey.evaluate({ ...tideSurveyExample, values: { ...tideSurveyExample.values, anchored: 'true' } }))
      .toMatchObject({ ok: false, diagnostics: [{ code: 'INVALID_VALUE', path: ['values', 'anchored'] }] });
    const guild = unwrap(compileCharacterPackage(withFields(emberGuild.forms[0]!.fields.map((field) =>
      field.kind === 'derived' ? { ...field, max: 6 } : field))));
    expect(guild.evaluate(emberGuildExample))
      .toMatchObject({ ok: false, diagnostics: [{ code: 'DERIVED_OUT_OF_RANGE', path: ['derived', 'ward'] }] });
  });
});

describe('character package compiler', () => {
  const guildFields = emberGuild.forms[0]!.fields;

  it.each([
    ['unknown field kind', withFields([{ ...guildFields[0], kind: 'unknown' }]), 'INVALID_SHAPE'],
    ['unknown custom type', withFields([{ ...guildFields[0], valueType: 'unknown' }]), 'INVALID_SHAPE'],
    ['duplicate field ID', withFields([guildFields[0], guildFields[0]]), 'DUPLICATE_ID'],
    ['duplicate form ID', { ...emberGuild, forms: [...emberGuild.forms, ...emberGuild.forms] }, 'DUPLICATE_ID'],
    ['duplicate slot ID', { ...emberGuild, forms: [{
      ...emberGuild.forms[0], equipmentSlots: [{ id: 'slot', label: 'A' }, { id: 'slot', label: 'B' }],
    }] }, 'DUPLICATE_ID'],
    ['duplicate choice ID', withFields([{ ...guildFields[0], options: [{ id: 'a', label: 'A' }, { id: 'a', label: 'B' }] }]), 'DUPLICATE_ID'],
    ['missing reference', withFields([derivedField('a', 'absent', 'absent')]), 'UNKNOWN_REFERENCE'],
    ['non-numeric reference', withFields([guildFields[0], derivedField('a', 'calling', 'calling')]), 'INVALID_REFERENCE_TYPE'],
    ['inverted resource bounds', withFields([{ id: 'charge', label: 'Charge', kind: 'resource', edit: 'owner', min: 8, max: 4 }]), 'INVALID_RANGE'],
    ['malformed release version', { ...emberGuild, version: '01.0.0' }, 'INVALID_SHAPE'],
    ['unsupported format', { ...emberGuild, formatVersion: 2 }, 'INVALID_SHAPE'],
    ['unsupported semantics', { ...emberGuild, semanticsVersion: 2 }, 'INVALID_SHAPE'],
  ])('rejects %s', (_name, definition, code) => {
    const result = compileCharacterPackage(definition);
    expect(result).toMatchObject({ ok: false, diagnostics: [{ code }] });
    if (!result.ok) expect(result.diagnostics.every((item) => characterDiagnosticSchema.safeParse(item).success)).toBe(true);
  });

  it.each([
    [[derivedField('a', 'a', 'a')], ['a', 'a']],
    [[derivedField('b', 'c', 'c'), derivedField('a', 'b', 'b'), derivedField('c', 'a', 'a')], ['a', 'b', 'c', 'a']],
  ])('reports a closed cycle path', (fields, path) => {
    expect(compileCharacterPackage(withFields(fields))).toMatchObject({
      ok: false, diagnostics: [{ code: 'CYCLE', cycle: path }],
    });
  });

  it('evaluates in deterministic order after reordering field declarations', () => {
    const originalForm = tideSurvey.forms[0]!;
    const extra = derivedField('alpha', 'charge', 'drift');
    const fields = [...originalForm.fields, extra];
    const original = unwrap(compileCharacterPackage({ ...tideSurvey, forms: [{ ...originalForm, fields }] }));
    const reversed = unwrap(compileCharacterPackage({ ...tideSurvey, forms: [{ ...originalForm, fields: [...fields].reverse() }] }));
    const expected = unwrap(original.evaluate(tideSurveyExample)).derived;
    expect(expected).toEqual({ alpha: 9, balance: 3, margin: 2 });
    expect(unwrap(original.evaluate(tideSurveyExample)).derived).toEqual(expected);
    expect(Object.entries(unwrap(reversed.evaluate(tideSurveyExample)).derived)).toEqual(Object.entries(expected));
  });

  it('caps field count and rejects a form that exceeds the calculation budget', () => {
    const fields = Array.from({ length: characterLimits.fields + 1 }, (_, index) => ({
      id: 'field-' + index, label: 'Field', kind: 'derived', edit: 'readonly', min: 0, max: 8,
      formula: { op: 'sum', args: Array.from({ length: characterLimits.operands }, () => ({ literal: 1 })) },
    }));
    expect(compileCharacterPackage(withFields(fields))).toMatchObject({ ok: false, diagnostics: [{ code: 'INVALID_SHAPE' }] });
    const full = Math.floor(characterLimits.evaluationBudget / (1 + characterLimits.operands));
    const exactBudget = [...fields.slice(0, full), {
      ...fields[full]!, formula: { op: 'sum', args: [{ literal: 1 }, { literal: 1 }, { literal: 1 }] },
    }];
    expect(compileCharacterPackage(withFields(exactBudget)).ok).toBe(true);
    expect(compileCharacterPackage(withFields(fields.slice(0, full + 1))))
      .toEqual({ ok: false, diagnostics: [{ code: 'BUDGET_EXCEEDED', path: ['forms', 0, 'fields'] }] });
  });

  it('normalizes signed zero consistently with the package digest', () => {
    const field = {
      ...derivedField('a', 'unused', 'unused'),
      formula: { op: 'min', args: [{ literal: -0 }, { literal: 0 }] },
    };
    const compiled = unwrap(compileCharacterPackage(withFields([field])));
    expect(unwrap(compiled.evaluate({ formId: 'guild-member', values: {} })).derived.a).toBe(0);
    expect(compileCharacterPackage(withFields([{
      ...field, formula: { op: 'min', args: [{ literal: 0 }, { literal: 0 }] },
    }]), compiled.pin).ok).toBe(true);
  });

  it('reproduces a fixed digest across object key order and rejects changes under a pin', () => {
    const definition = structuredClone(emberGuild);
    const compiled = unwrap(compileCharacterPackage(definition));
    const { forms, ...identity } = definition;
    expect(unwrap(compileCharacterPackage({ forms, ...identity }, compiled.pin)).pin.digest)
      .toBe('9cca33646b4c38c9c55d0e3ed505bef4e707fdeca2046af84e866d365e07ffcc');
    expect(compileCharacterPackage(definition, { ...compiled.pin, version: '2.0.0' }))
      .toMatchObject({ ok: false, diagnostics: [{ code: 'INVALID_VALUE', path: ['pin', 'version'] }] });
    forms[0]!.fields[0]!.label = 'Changed';
    expect(compileCharacterPackage(definition, compiled.pin))
      .toMatchObject({ ok: false, diagnostics: [{ code: 'DIGEST_MISMATCH' }] });
    expect(unwrap(compiled.evaluate(emberGuildExample)).derived).toEqual({ ward: 7 });
    expect(Object.isFrozen(compiled.pin)).toBe(true);
    const changed = unwrap(compileCharacterPackage(definition));
    expect(compileCharacterCatalog([{ definition: emberGuild, pin: compiled.pin }, { definition, pin: changed.pin }]))
      .toMatchObject({ ok: false, diagnostics: [{ code: 'VERSION_COLLISION' }] });
    expect(compileCharacterCatalog([{ definition, pin: undefined }]))
      .toMatchObject({ ok: false, diagnostics: [{ code: 'INVALID_SHAPE', path: [0, 'pin'] }] });
  });
});
