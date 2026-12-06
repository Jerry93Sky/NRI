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
  if ('maxLength' in field && field.multiline) return <label>{field.label}
    <textarea name={field.id} maxLength={field.maxLength} rows={3} defaultValue={String(value ?? '')} /></label>;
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

export function appliesToCharacter(field: CharacterSheetField, values: CharacterState['values']) {
  if (field.id === 'creation-profile') return false;
  if (typeof values['spell-ability'] !== 'number') return true;
  return !(field.groupId === 'magic' && values['spell-ability'] === 0) &&
    !(field.id.startsWith('second-wind') && values['second-wind-max'] === 0) &&
    !(field.id.startsWith('lay-on-hands') && values['lay-on-hands-max'] === 0);
}

type SheetGroupsProps = {
  form: CharacterSheetView['form'];
  values: CharacterState['values'];
  derived: Record<string, number>;
  compact: boolean;
  preserveInputs?: boolean;
  copy: CharacterCopy;
};

export function SheetGroups({ form, values, derived, compact, copy, preserveInputs = false }: SheetGroupsProps) {
  const visible = new Set(form.fields.filter(field => appliesToCharacter(field, values) && field.display !== (compact ? 'expanded' : 'compact')));
  const fields = preserveInputs ? form.fields : [...visible];
  const declared = new Set(form.groups?.map((group) => group.id));
  const groups = (form.groups ?? []).map((group) => ({
    ...group, fields: fields.filter((field) => field.groupId === group.id),
  }));
  const remaining = fields.filter((field) => !field.groupId || !declared.has(field.groupId));
  for (const kind of ['characteristics', 'resources', 'calculated'] as const) {
    groups.push({ id: '_' + kind, label: copy[kind], fields: remaining.filter((field) =>
      (field.kind === 'derived' ? 'calculated' : field.kind === 'resource' ? 'resources' : 'characteristics') === kind) });
  }
  return <>{groups.filter((group) => group.fields.length).map((group) =>
    <fieldset className="sheet-field-group" key={group.id} hidden={!group.fields.some((field) => visible.has(field))}>
      <legend>{group.label}</legend>
      {group.description && <p className="muted">{group.description}</p>}
      {group.fields.map((field) => <div key={field.id} hidden={!visible.has(field)} className={'sheet-field sheet-' + field.kind}>
        <SheetField field={field} copy={copy} value={field.kind === 'derived' ? derived[field.id] : values[field.id]} />
        {field.description && <small>{field.description}</small>}
        {field.kind === 'resource' && <meter aria-label={field.label} min={field.min} max={field.max} value={Number(values[field.id])} />}
      </div>)}
    </fieldset>)}</>;
}
