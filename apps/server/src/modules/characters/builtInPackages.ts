import type { CharacterPackage, CharacterState } from '@nri/contracts/characters';
import { compileCharacterCatalog,compileCharacterPackage } from './rules.js';

const manual={
  packageId:'everdoor.manual',version:'1.0.0',formatVersion:1,semanticsVersion:1,
  forms:[{id:'manual-sheet',label:'Manual sheet',fields:[
    {id:'notes',label:'Notes',kind:'custom',valueType:'text',edit:'owner',maxLength:512},
  ],equipmentSlots:[]}],
} satisfies CharacterPackage;
const compiledManual=compileCharacterPackage(manual);
if(!compiledManual.ok)throw Error('Built-in manual sheet failed validation');
export const manualSheet={pin:compiledManual.value.pin,formId:'manual-sheet',values:{notes:''}} as const;

export const emberGuild = {
  packageId: 'everdoor.ember-guild',
  version: '1.0.0',
  formatVersion: 1,
  semanticsVersion: 1,
  forms: [{
    id: 'guild-member',
    label: 'Guild member',
    fields: [
      { id: 'calling', label: 'Calling', kind: 'custom', valueType: 'choice', edit: 'manager',
        options: [{ id: 'warden', label: 'Warden' }, { id: 'scribe', label: 'Scribe' }] },
      { id: 'resolve', label: 'Resolve', kind: 'attribute', edit: 'owner', min: 0, max: 8 },
      { id: 'wardcraft', label: 'Wardcraft', kind: 'skill', edit: 'owner', min: 0, max: 5 },
      { id: 'embers', label: 'Embers', kind: 'resource', edit: 'owner', min: 0, max: 12 },
      { id: 'ward', label: 'Ward', kind: 'derived', edit: 'readonly', min: 0, max: 13,
        formula: { op: 'sum', args: [{ fieldId: 'resolve' }, { fieldId: 'wardcraft' }] } },
    ],
    equipmentSlots: [{ id: 'focus', label: 'Focus' }, { id: 'mantle', label: 'Mantle' }],
  }],
} satisfies CharacterPackage;

export const tideSurvey = {
  packageId: 'everdoor.tide-survey',
  version: '1.0.0',
  formatVersion: 1,
  semanticsVersion: 1,
  forms: [{
    id: 'survey-log',
    label: 'Survey log',
    fields: [
      { id: 'station', label: 'Station', kind: 'custom', valueType: 'text', edit: 'owner', maxLength: 40 },
      { id: 'anchored', label: 'Anchored', kind: 'custom', valueType: 'boolean', edit: 'owner' },
      { id: 'signal', label: 'Signal', kind: 'custom', valueType: 'integer', edit: 'owner', min: -8, max: 8 },
      { id: 'charge', label: 'Charge', kind: 'resource', edit: 'owner', min: 0, max: 8 },
      { id: 'drift', label: 'Drift', kind: 'resource', edit: 'manager', min: 0, max: 6 },
      { id: 'balance', label: 'Balance', kind: 'derived', edit: 'readonly', min: -6, max: 8,
        formula: { op: 'subtract', args: [{ fieldId: 'charge' }, { fieldId: 'drift' }] } },
      { id: 'margin', label: 'Margin', kind: 'derived', edit: 'readonly', min: -8, max: 8,
        formula: { op: 'min', args: [{ fieldId: 'balance' }, { fieldId: 'signal' }] } },
    ],
    equipmentSlots: [],
  }],
} satisfies CharacterPackage;

export const emberGuildExample = {
  formId: 'guild-member', values: { calling: 'warden', resolve: 4, wardcraft: 3, embers: 9 },
} satisfies CharacterState;

export const tideSurveyExample = {
  formId: 'survey-log', values: { station: 'Outer bank', anchored: true, signal: 2, charge: 6, drift: 3 },
} satisfies CharacterState;

export const characterStarters = [
  { label: 'Ember Guild', packageId: emberGuild.packageId, version: emberGuild.version, state: emberGuildExample },
  { label: 'Tide Survey', packageId: tideSurvey.packageId, version: tideSurvey.version, state: tideSurveyExample },
] as const;

export function loadBuiltInCharacterPackages() {
  return compileCharacterCatalog([
    { definition: emberGuild, pin: { packageId: 'everdoor.ember-guild', version: '1.0.0', formatVersion: 1, semanticsVersion: 1,
      digest: '9cca33646b4c38c9c55d0e3ed505bef4e707fdeca2046af84e866d365e07ffcc' } },
    { definition: tideSurvey, pin: { packageId: 'everdoor.tide-survey', version: '1.0.0', formatVersion: 1, semanticsVersion: 1,
      digest: 'ffb46f6c9441c16984b2a5bf9f4974ebaae0d90b2758fef44f2c1360775dc284' } },
    {definition:manual,pin:manualSheet.pin},
  ]);
}
