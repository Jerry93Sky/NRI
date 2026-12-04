import { useState } from 'react';
import type { RuleField, RuleForm, RulesetDefinition } from '@nri/contracts/rules';
import { FormulaEditor } from './FormulaEditor';
import { FieldLabel, OrderButtons, nextId, reorder, type T } from './rulesUi';

type FieldKind =
  | 'attribute'
  | 'skill'
  | 'resource'
  | 'integer'
  | 'text'
  | 'multiline'
  | 'choice'
  | 'boolean'
  | 'derived';
const labels: Record<FieldKind, [string, string]> = {
  attribute: ['Attribute', 'Характеристика'],
  skill: ['Skill', 'Навык'],
  resource: ['Resource', 'Ресурс'],
  derived: ['Calculated field', 'Вычисляемое поле'],
  integer: ['Integer', 'Целое число'],
  text: ['Short text', 'Короткий текст'],
  multiline: ['Long text', 'Многострочный текст'],
  choice: ['Choice', 'Список'],
  boolean: ['Checkbox', 'Флажок'],
};
export function newField(kind: FieldKind, fields: RuleField[], t: T): RuleField {
  const id = nextId(kind, fields),
    label = t(...labels[kind]) + ' ' + id.split('-').at(-1);
  const base = { id, label, edit: 'owner' as const, read: 'public' as const, useInFormula: true };
  const range = { min: 0, max: 100, default: 0 };
  switch (kind) {
    case 'attribute':
    case 'skill':
    case 'resource':
      return { ...base, kind, ...range };
    case 'derived':
      return {
        ...base,
        kind,
        edit: 'readonly',
        min: -10000,
        max: 10000,
        formula: { op: 'literal', value: 0 },
      };
    case 'integer':
      return { ...base, kind: 'custom', valueType: kind, ...range };
    case 'choice':
      return {
        ...base,
        kind: 'custom',
        valueType: kind,
        useInFormula: false,
        options: [{ id: 'option-1', label: t('Option 1', 'Вариант 1') }],
        default: 'option-1',
      };
    case 'boolean':
      return { ...base, kind: 'custom', valueType: kind, default: false };
    case 'text':
    case 'multiline':
      return { ...base, kind: 'custom', valueType: kind, useInFormula: false, maxLength: 256, default: '' };
  }
}

function references(value: unknown, key: string, id: string): boolean {
  if (!value || typeof value !== 'object') return false;
  return Object.entries(value).some(([k, v]) => (k === key ? v === id : references(v, key, id)));
}
export function dependents(def: RulesetDefinition, key: 'fieldId' | 'stateId', id: string, formId?: string) {
  return [
    ...def.forms
      .filter((f) => !formId || f.id === formId)
      .flatMap((f) =>
        f.fields
          .filter((item) => item.kind === 'derived' && references(item.formula, key, id))
          .map((item) => item.label)
      ),
    ...def.actions
      .filter(
        (a) =>
          (!formId || a.formId === formId) &&
          (references(a, key, id) || (key === 'fieldId' && a.targetFieldId === id))
      )
      .map((a) => a.label),
  ];
}

export function AccessSelect({
  value,
  set,
  t,
  label,
}: {
  value: RuleField['read'];
  set: (v: RuleField['read']) => void;
  t: T;
  label: string;
}) {
  return (
    <FieldLabel label={label}>
      <select value={value} onChange={(e) => set(e.target.value as RuleField['read'])}>
        <option value="public">{t('Public', 'Общедоступно')}</option>
        <option value="owner">{t('Character owner & GM', 'Владелец и ведущий')}</option>
        <option value="manager">{t('GM only', 'Только ведущий')}</option>
      </select>
    </FieldLabel>
  );
}

export type EditorProps = {
  def: RulesetDefinition;
  onChange: (value: RulesetDefinition) => void;
  form: RuleForm;
  onForm: (form: RuleForm) => void;
  t: T;
};
export function FormEditor({
  def,
  onChange,
  form,
  onForm,
  formId,
  setFormId,
  t,
}: EditorProps & { formId: string; setFormId: (id: string) => void }) {
  const [picked, setPicked] = useState(form.fields[0]?.id ?? '');
  const [kind, setKind] = useState<FieldKind>('attribute');
  const field = form.fields.find((f) => f.id === picked) ?? form.fields[0];
  const changeField = (next: RuleField) =>
    onForm({ ...form, fields: form.fields.map((f) => (f.id === next.id ? next : f)) });
  const used = field ? dependents(def, 'fieldId', field.id, form.id) : [];
  function addForm() {
    const id = nextId('form', def.forms);
    const first = newField('attribute', [], t);
    onChange({
      ...def,
      forms: [
        ...def.forms,
        {
          id,
          label: t('Character form', 'Форма персонажа') + ' ' + (def.forms.length + 1),
          fields: [first],
          groups: [],
        },
      ],
    });
    setFormId(id);
    setPicked(first.id);
  }
  return (
    <section>
      <div className="rules-inputs">
        <FieldLabel label={t('Character form', 'Форма персонажа')}>
          <select value={formId} onChange={(e) => setFormId(e.target.value)}>
            {def.forms.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </FieldLabel>
        <button className="button secondary" type="button" disabled={def.forms.length >= 8} onClick={addForm}>
          {t('Add form', 'Добавить форму')}
        </button>
      </div>
      <FieldLabel label={t('Form name', 'Название формы')}>
        <input
          maxLength={80}
          value={form.label}
          onChange={(e) => onForm({ ...form, label: e.target.value })}
        />
      </FieldLabel>
      <div className="rules-field-nav" aria-label={t('Fields', 'Поля')}>
        {form.fields.map((f) => (
          <button type="button" key={f.id} aria-pressed={field?.id === f.id} onClick={() => setPicked(f.id)}>
            {f.label || f.id}
          </button>
        ))}
      </div>
      <div className="rules-inputs">
        <FieldLabel label={t('Field type', 'Тип поля')}>
          <select value={kind} onChange={(e) => setKind(e.target.value as FieldKind)}>
            {(Object.keys(labels) as FieldKind[]).map((k) => (
              <option key={k} value={k}>
                {t(...labels[k])}
              </option>
            ))}
          </select>
        </FieldLabel>
        <button
          type="button"
          className="button secondary"
          disabled={form.fields.length >= 64}
          onClick={() => {
            const f = newField(kind, form.fields, t);
            onForm({ ...form, fields: [...form.fields, f] });
            setPicked(f.id);
          }}
        >
          {t('Add field', 'Добавить поле')}
        </button>
      </div>
      {field && (
        <div className="rules-paper-panel" key={field.id}>
          <div className="rules-section-heading">
            <h3>{t(...labels[field.kind === 'custom' ? field.valueType : field.kind])}</h3>
            <span className="rules-id">{field.id}</span>
          </div>
          <FieldLabel label={t('Field name', 'Название поля')}>
            <input
              value={field.label}
              maxLength={80}
              onChange={(e) => changeField({ ...field, label: e.target.value })}
            />
          </FieldLabel>
          <FieldLabel label={t('Description', 'Описание')}>
            <textarea
              rows={2}
              maxLength={512}
              value={field.description ?? ''}
              onChange={(e) => changeField({ ...field, description: e.target.value })}
            />
          </FieldLabel>
          {'min' in field && (
            <div className="rules-inputs">
              {(['min', 'max'] as const).map((key) => (
                <FieldLabel
                  key={key}
                  label={key === 'min' ? t('Minimum', 'Минимум') : t('Maximum', 'Максимум')}
                >
                  <input
                    type="number"
                    value={field[key]}
                    onChange={(e) => changeField({ ...field, [key]: Number(e.target.value) })}
                  />
                </FieldLabel>
              ))}
              {'default' in field && (
                <FieldLabel label={t('Initial value', 'Начальное значение')}>
                  <input
                    type="number"
                    value={field.default}
                    onChange={(e) => changeField({ ...field, default: Number(e.target.value) })}
                  />
                </FieldLabel>
              )}
            </div>
          )}
          {field.kind === 'custom' && field.valueType === 'boolean' && (
            <label className="rules-check">
              <input
                type="checkbox"
                checked={field.default}
                onChange={(e) => changeField({ ...field, default: e.target.checked })}
              />
              {t('Initially checked', 'Изначально отмечено')}
            </label>
          )}
          {field.kind === 'custom' && 'maxLength' in field && (
            <div className="rules-inputs">
              <FieldLabel label={t('Character limit', 'Лимит символов')}>
                <input
                  type="number"
                  min={1}
                  max={512}
                  value={field.maxLength}
                  onChange={(e) => changeField({ ...field, maxLength: Number(e.target.value) })}
                />
              </FieldLabel>
              <FieldLabel label={t('Initial text', 'Начальный текст')}>
                <textarea
                  value={field.default}
                  maxLength={512}
                  onChange={(e) => changeField({ ...field, default: e.target.value })}
                />
              </FieldLabel>
            </div>
          )}
          {field.kind === 'custom' && field.valueType === 'choice' && (
            <fieldset>
              <legend>{t('Choices', 'Варианты')}</legend>
              {field.options.map((o, i) => (
                <div className="rules-inputs" key={o.id}>
                  <FieldLabel label={t('Option ', 'Вариант ') + (i + 1)}>
                    <input
                      maxLength={80}
                      value={o.label}
                      onChange={(e) =>
                        changeField({
                          ...field,
                          options: field.options.map((v, j) =>
                            i === j ? { ...v, label: e.target.value } : v
                          ),
                        })
                      }
                    />
                  </FieldLabel>
                  <button
                    type="button"
                    className="quiet-button"
                    disabled={field.options.length === 1}
                    onClick={() => {
                      const next = field.options.filter((v) => v.id !== o.id);
                      changeField({
                        ...field,
                        options: next,
                        default: o.id === field.default ? next[0]!.id : field.default,
                      });
                    }}
                  >
                    {t('Remove option', 'Удалить вариант')}
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="quiet-button"
                disabled={field.options.length >= 16}
                onClick={() =>
                  changeField({
                    ...field,
                    options: [
                      ...field.options,
                      { id: nextId('option', field.options), label: t('New option', 'Новый вариант') },
                    ],
                  })
                }
              >
                {t('Add option', 'Добавить вариант')}
              </button>
              <FieldLabel label={t('Initial choice', 'Начальный вариант')}>
                <select
                  value={field.default}
                  onChange={(e) => changeField({ ...field, default: e.target.value })}
                >
                  {field.options.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </FieldLabel>
            </fieldset>
          )}
          {field.kind === 'derived' && (
            <FormulaEditor
              expr={field.formula}
              set={(formula) => changeField({ ...field, formula })}
              fields={form.fields}
              states={def.states}
              scope="derived"
              t={t}
              label={t('Calculated formula', 'Формула вычисления')}
            />
          )}
          <div className="rules-inputs">
            <AccessSelect
              label={t('Who can read', 'Кто читает')}
              value={field.read}
              set={(read) => changeField({ ...field, read })}
              t={t}
            />
            {field.kind !== 'derived' && (
              <FieldLabel label={t('Who can edit', 'Кто редактирует')}>
                <select
                  value={field.edit}
                  onChange={(e) => changeField({ ...field, edit: e.target.value as RuleField['edit'] })}
                >
                  <option value="owner">{t('Character owner & GM', 'Владелец и ведущий')}</option>
                  <option value="manager">{t('GM only', 'Только ведущий')}</option>
                  <option value="readonly">{t('Read only', 'Только чтение')}</option>
                </select>
              </FieldLabel>
            )}
          </div>
          <label className="rules-check">
            <input
              type="checkbox"
              checked={field.useInFormula}
              onChange={(e) => changeField({ ...field, useInFormula: e.target.checked })}
            />
            {t('Allow in formulas', 'Доступно для формул')}
          </label>
          <footer className="rules-row">
            {used.length > 0 && <small>{t('Used by ', 'Используется в ') + used.join(', ')}</small>}
            <button
              type="button"
              className="quiet-button"
              disabled={used.length > 0 || form.fields.length === 1}
              onClick={() => {
                onForm({ ...form, fields: form.fields.filter((f) => f.id !== field.id) });
                setPicked('');
              }}
            >
              {t('Remove field', 'Удалить поле')}
            </button>
          </footer>
        </div>
      )}
    </section>
  );
}

export function LayoutEditor({ form, onForm, t }: Pick<EditorProps, 'form' | 'onForm' | 't'>) {
  return (
    <div>
      <FieldLabel label={t('Sheet title', 'Название листа')}>
        <input
          value={form.label}
          maxLength={80}
          onChange={(e) => onForm({ ...form, label: e.target.value })}
        />
      </FieldLabel>
      <div className="rules-section-heading">
        <h3>{t('Groups', 'Группы')}</h3>
        <button
          type="button"
          className="quiet-button"
          disabled={form.groups.length >= 16}
          onClick={() =>
            onForm({
              ...form,
              groups: [
                ...form.groups,
                { id: nextId('group', form.groups), label: t('New group', 'Новая группа') },
              ],
            })
          }
        >
          {t('Add group', 'Добавить группу')}
        </button>
      </div>
      {form.groups.map((g, i) => (
        <div className="rules-layout-row" key={g.id}>
          <FieldLabel label={t('Group name', 'Название группы')}>
            <input
              maxLength={80}
              value={g.label}
              onChange={(e) =>
                onForm({
                  ...form,
                  groups: form.groups.map((v) => (v.id === g.id ? { ...v, label: e.target.value } : v)),
                })
              }
            />
          </FieldLabel>
          <FieldLabel label={t('Sheet text', 'Текст на листе')}>
            <input
              value={g.description ?? ''}
              maxLength={512}
              onChange={(e) =>
                onForm({
                  ...form,
                  groups: form.groups.map((v) => (v.id === g.id ? { ...v, description: e.target.value } : v)),
                })
              }
            />
          </FieldLabel>
          <OrderButtons
            t={t}
            label={g.label}
            index={i}
            length={form.groups.length}
            move={(d) => onForm({ ...form, groups: reorder(form.groups, i, d) })}
          />
        </div>
      ))}
      <h3>{t('Field order', 'Порядок полей')}</h3>
      {form.fields.map((f, i) => (
        <div className="rules-layout-row" key={f.id}>
          <strong>{f.label}</strong>
          <FieldLabel label={t('Group', 'Группа')}>
            <select
              value={f.groupId ?? ''}
              onChange={(e) =>
                onForm({
                  ...form,
                  fields: form.fields.map((v) =>
                    v.id === f.id ? { ...v, groupId: e.target.value || undefined } : v
                  ),
                })
              }
            >
              <option value="">{t('Ungrouped', 'Без группы')}</option>
              {form.groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </select>
          </FieldLabel>
          <FieldLabel label={t('Display', 'Отображение')}>
            <select
              value={f.display ?? 'both'}
              onChange={(e) =>
                onForm({
                  ...form,
                  fields: form.fields.map((v) =>
                    v.id === f.id ? { ...v, display: e.target.value as 'both' | 'expanded' | 'compact' } : v
                  ),
                })
              }
            >
              <option value="both">{t('Both views', 'Оба режима')}</option>
              <option value="expanded">{t('Expanded', 'Подготовка')}</option>
              <option value="compact">{t('Compact', 'За столом')}</option>
            </select>
          </FieldLabel>
          <OrderButtons
            t={t}
            label={f.label}
            index={i}
            length={form.fields.length}
            move={(d) => onForm({ ...form, fields: reorder(form.fields, i, d) })}
          />
        </div>
      ))}
    </div>
  );
}
