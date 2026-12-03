import type { CharacterSheetField, CharacterState } from '@nri/contracts/characters';
import type { CharacterSheetView } from '@nri/contracts/character-persistence';
import type { CharacterCopy } from './characterCopy';

type Value = CharacterState['values'][string];

export function SheetField({ field, value, copy }: { field: CharacterSheetField; value: Value | undefined; copy: CharacterCopy }) {
  if (field.kind === 'derived') return <label>{field.label} <small>{copy.derived}</small><output>{value}</output></label>;
  if (!field.editable) {
    const text = typeof value === 'boolean' ? (value ? copy.yes : copy.no) : value;
    const choice = 'options' in field ? field.options.find(({ id }) => id === value)?.label : undefined;
    return <label>{field.label}<small>{copy.protected}</small><output>{choice ?? text}</output></label>;
  }
  if ('options' in field) return <label>{field.label}
    <select name={field.id} defaultValue={String(value)}>{field.options.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}</select>
  </label>;
  if ('min' in field) return <label>{field.label}
    <input name={field.id} type="number" step={1} min={field.min} max={field.max} defaultValue={Number(value)} required />
  </label>;
  if ('maxLength' in field) return <label>{field.label}<input name={field.id} maxLength={field.maxLength} defaultValue={String(value ?? '')} /></label>;
  return <label className="character-studio-checkbox"><input name={field.id} type="checkbox" defaultChecked={value === true} />{field.label}</label>;
}

export function collectSheetValues({ fields }: CharacterSheetView['form'], submitted: FormData) {
  const values: CharacterState['values'] = {};
  for (const field of fields) {
    if (!field.editable) continue;
    const raw = submitted.get(field.id);
    values[field.id] = 'min' in field ? Number(raw)
      : field.kind === 'custom' && field.valueType === 'boolean' ? raw !== null
      : String(raw ?? '');
  }
  return values;
}
