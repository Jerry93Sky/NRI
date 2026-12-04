import { useState } from 'react';
import type { RuleAction, RuleEffect, RulesetDefinition } from '@nri/contracts/rules';
import { AccessSelect, dependents, type EditorProps } from './FormEditor';
import { FormulaEditor } from './FormulaEditor';
import { Empty, FieldLabel, nextId, type T } from './rulesUi';

export function StatesEditor({ def, onChange, t }: Pick<EditorProps, 'def' | 'onChange' | 't'>) {
  const [picked, setPicked] = useState('');
  const current = def.states.find((v) => v.id === picked) ?? def.states[0];
  const set = (state: RulesetDefinition['states'][number]) =>
    onChange({ ...def, states: def.states.map((v) => (v.id === state.id ? state : v)) });
  const used = current ? dependents(def, 'stateId', current.id) : [];
  return (
    <section>
      <div className="rules-field-nav">
        {def.states.map((s) => (
          <button
            type="button"
            aria-pressed={s.id === current?.id}
            key={s.id}
            onClick={() => setPicked(s.id)}
          >
            {s.label}
          </button>
        ))}
        <button
          className="button secondary"
          type="button"
          disabled={def.states.length >= 32}
          onClick={() => {
            const id = nextId('state', def.states);
            onChange({
              ...def,
              states: [
                ...def.states,
                {
                  id,
                  label: t('New state', 'Новое состояние'),
                  description: '',
                  icon: 'star',
                  read: 'public',
                },
              ],
            });
            setPicked(id);
          }}
        >
          {t('Add state', 'Добавить состояние')}
        </button>
      </div>
      {current ? (
        <div className="rules-paper-panel">
          <FieldLabel label={t('State name', 'Название состояния')}>
            <input
              value={current.label}
              maxLength={80}
              onChange={(e) => set({ ...current, label: e.target.value })}
            />
          </FieldLabel>
          <FieldLabel label={t('Description', 'Описание')}>
            <textarea
              value={current.description}
              maxLength={512}
              onChange={(e) => set({ ...current, description: e.target.value })}
            />
          </FieldLabel>
          <div className="rules-inputs">
            <FieldLabel label={t('Symbol', 'Знак')}>
              <select
                value={current.icon}
                onChange={(e) => set({ ...current, icon: e.target.value as typeof current.icon })}
              >
                {[
                  ['star', '★', t('Star', 'Звезда')],
                  ['shield', '⬟', t('Shield', 'Щит')],
                  ['drop', '◊', t('Drop', 'Капля')],
                  ['flame', '♨', t('Flame', 'Пламя')],
                  ['leaf', '❧', t('Leaf', 'Лист')],
                ].map(([v, s, l]) => (
                  <option key={v} value={v}>
                    {s} {l}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <AccessSelect
              t={t}
              label={t('Who can read', 'Кто читает')}
              value={current.read}
              set={(read) => set({ ...current, read })}
            />
          </div>
          {used.length > 0 && <p>{t('Used by ', 'Используется в ') + used.join(', ')}</p>}
          <button
            type="button"
            className="quiet-button"
            disabled={!!used.length}
            onClick={() => onChange({ ...def, states: def.states.filter((v) => v.id !== current.id) })}
          >
            {t('Remove state', 'Удалить состояние')}
          </button>
        </div>
      ) : (
        <Empty>
          {t(
            'Add a state that actions can give or remove from a character.',
            'Добавьте состояние, которое действие присваивает персонажу или снимает с него.'
          )}
        </Empty>
      )}
    </section>
  );
}

export function ActionEditor({ def, onChange, form, t }: EditorProps) {
  const list = def.actions.filter((a) => a.formId === form.id);
  const [picked, setPicked] = useState('');
  const current = list.find((a) => a.id === picked) ?? list[0];
  const update = (a: RuleAction) =>
    onChange({ ...def, actions: def.actions.map((v) => (a.id === v.id ? a : v)) });
  const resources = form.fields.filter((f) => f.kind === 'resource');
  function addAction() {
    const id = nextId('action', def.actions);
    const action: RuleAction = {
      id,
      formId: form.id,
      label: t('New action', 'Новое действие'),
      description: '',
      difficulty: 10,
      audience: 'owner',
      automation: 'auto',
      check: { op: 'dice', count: 1, sides: 20 },
      costs: [],
      outcomes: [
        {
          id: 'success',
          label: t('Success', 'Успех'),
          when: { op: 'gte', args: [{ op: 'score' }, { op: 'difficulty' }] },
          effects: [],
        },
        { id: 'failure', label: t('Failure', 'Неудача'), effects: [] },
      ],
    };
    onChange({ ...def, actions: [...def.actions, action] });
    setPicked(id);
  }
  const exprProps = { fields: form.fields, states: def.states, t, hasTarget: !!current?.targetFieldId };
  return (
    <section>
      <div className="rules-field-nav">
        {list.map((a) => (
          <button
            type="button"
            key={a.id}
            aria-pressed={current?.id === a.id}
            onClick={() => setPicked(a.id)}
          >
            {a.label || a.id}
          </button>
        ))}
        <button
          type="button"
          className="button secondary"
          disabled={def.actions.length >= 48}
          onClick={addAction}
        >
          {t('Add action', 'Добавить действие')}
        </button>
      </div>
      {!current ? (
        <Empty icon="dice">
          {t(
            'Create an action for this form to combine a check, its costs and its outcomes.',
            'Создайте действие для этой формы и укажите проверку, стоимость и исходы.'
          )}
        </Empty>
      ) : (
        <div key={current.id} className="rules-action-editor">
          <FieldLabel label={t('Action name', 'Название действия')}>
            <input
              value={current.label}
              maxLength={80}
              onChange={(e) => update({ ...current, label: e.target.value })}
            />
          </FieldLabel>
          <FieldLabel label={t('Description', 'Описание')}>
            <textarea
              rows={2}
              maxLength={512}
              value={current.description}
              onChange={(e) => update({ ...current, description: e.target.value })}
            />
          </FieldLabel>
          <div className="rules-inputs">
            <FieldLabel label={t('Automation', 'Автоматизация')}>
              <select
                value={current.automation}
                onChange={(e) =>
                  update({ ...current, automation: e.target.value as RuleAction['automation'] })
                }
              >
                <option value="auto">{t('Apply automatically', 'Применять автоматически')}</option>
                <option value="confirm">{t('GM confirmation', 'Подтверждение ведущего')}</option>
                <option value="calculate">{t('Calculate only', 'Только расчёт')}</option>
              </select>
            </FieldLabel>
            <AccessSelect
              t={t}
              label={t('Result audience', 'Кто видит результат')}
              value={current.audience}
              set={(audience) => update({ ...current, audience })}
            />
            <FieldLabel label={t('Difficulty', 'Сложность')}>
              <input
                type="number"
                value={current.difficulty}
                onChange={(e) => update({ ...current, difficulty: Number(e.target.value) })}
              />
            </FieldLabel>
          </div>
          <FieldLabel label={t('Target field', 'Поле цели')}>
            <select
              value={current.targetFieldId ?? ''}
              onChange={(e) => update({ ...current, targetFieldId: e.target.value || undefined })}
            >
              <option value="">{t('No target', 'Без цели')}</option>
              {form.fields
                .filter((f) => f.read === 'public' && f.useInFormula && 'min' in f)
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
            </select>
          </FieldLabel>
          <label className="rules-check">
            <input
              type="checkbox"
              checked={!!current.available}
              onChange={(e) =>
                update({
                  ...current,
                  available: e.target.checked ? { op: 'literal', value: true } : undefined,
                })
              }
            />
            {t('Availability condition', 'Условие доступности')}
          </label>
          {current.available && (
            <FormulaEditor
              {...exprProps}
              scope="condition"
              label={t('Available when', 'Доступно при условии')}
              expr={current.available}
              set={(available) => update({ ...current, available })}
            />
          )}
          <div className="rules-section-heading">
            <h3>{t('Resource costs', 'Расход ресурсов')}</h3>
            <button
              type="button"
              className="quiet-button"
              disabled={resources.length === 0 || current.costs.length >= 8}
              onClick={() =>
                update({ ...current, costs: [...current.costs, { fieldId: resources[0]!.id, amount: 1 }] })
              }
            >
              {t('Add cost', 'Добавить стоимость')}
            </button>
          </div>
          {!resources.length && (
            <p className="muted">
              {t(
                'Add a resource to the character form to set a cost.',
                'Добавьте ресурс в форму персонажа для настройки стоимости.'
              )}
            </p>
          )}
          {current.costs.map((c, i) => (
            <div className="rules-layout-row" key={i}>
              <FieldLabel label={t('Cost resource', 'Расходуемый ресурс')}>
                <select
                  value={c.fieldId}
                  onChange={(e) =>
                    update({
                      ...current,
                      costs: current.costs.map((v, j) => (i === j ? { ...v, fieldId: e.target.value } : v)),
                    })
                  }
                >
                  {resources.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </FieldLabel>
              <FieldLabel label={t('Amount', 'Количество')}>
                <input
                  type="number"
                  min={1}
                  value={c.amount}
                  onChange={(e) =>
                    update({
                      ...current,
                      costs: current.costs.map((v, j) =>
                        i === j ? { ...v, amount: Number(e.target.value) } : v
                      ),
                    })
                  }
                />
              </FieldLabel>
              <button
                type="button"
                className="quiet-button"
                onClick={() => update({ ...current, costs: current.costs.filter((_, j) => j !== i) })}
              >
                {t('Remove cost', 'Убрать стоимость')}
              </button>
            </div>
          ))}
          <FormulaEditor
            {...exprProps}
            scope="check"
            label={t('Check formula', 'Формула проверки')}
            expr={current.check}
            set={(check) => update({ ...current, check })}
          />
          <div className="rules-section-heading">
            <h3>{t('Outcomes', 'Исходы')}</h3>
            <button
              className="quiet-button"
              type="button"
              disabled={current.outcomes.length >= 8}
              onClick={() =>
                update({
                  ...current,
                  outcomes: [
                    ...current.outcomes.slice(0, -1),
                    {
                      id: nextId('outcome', current.outcomes),
                      label: t('New outcome', 'Новый исход'),
                      when: { op: 'literal', value: true },
                      effects: [],
                    },
                    current.outcomes.at(-1)!,
                  ],
                })
              }
            >
              {t('Add outcome', 'Добавить исход')}
            </button>
          </div>
          {current.outcomes.map((o, i) => {
            const setOutcome = (value: typeof o) =>
              update({ ...current, outcomes: current.outcomes.map((item, j) => (i === j ? value : item)) });
            return (
              <details key={o.id} className="rules-outcome" open={i === 0 ? true : undefined}>
                <summary>
                  {o.label || o.id}{' '}
                  <small>{o.when ? t('Conditional', 'По условию') : t('Otherwise', 'Иначе')}</small>
                </summary>
                <FieldLabel label={t('Outcome name', 'Название исхода')}>
                  <input
                    maxLength={80}
                    value={o.label}
                    onChange={(e) => setOutcome({ ...o, label: e.target.value })}
                  />
                </FieldLabel>
                {o.when && (
                  <FormulaEditor
                    {...exprProps}
                    scope="outcome"
                    label={t('Condition', 'Условие')}
                    expr={o.when}
                    set={(when) => setOutcome({ ...o, when })}
                  />
                )}
                {o.effects.map((effect, j) => (
                  <EffectEditor
                    {...exprProps}
                    key={j}
                    effect={effect}
                    remove={() => setOutcome({ ...o, effects: o.effects.filter((_, n) => n !== j) })}
                    set={(v) =>
                      setOutcome({ ...o, effects: o.effects.map((item, n) => (n === j ? v : item)) })
                    }
                  />
                ))}
                <div className="rules-row">
                  <button
                    type="button"
                    className="button secondary"
                    disabled={o.effects.length >= 16}
                    onClick={() =>
                      setOutcome({
                        ...o,
                        effects: [
                          ...o.effects,
                          { type: 'message', text: t('Action completed', 'Действие выполнено') },
                        ],
                      })
                    }
                  >
                    {t('Add effect', 'Добавить эффект')}
                  </button>
                  {o.when && (
                    <button
                      type="button"
                      className="quiet-button"
                      onClick={() =>
                        update({ ...current, outcomes: current.outcomes.filter((v) => v.id !== o.id) })
                      }
                    >
                      {t('Remove outcome', 'Убрать исход')}
                    </button>
                  )}
                </div>
              </details>
            );
          })}
          <button
            type="button"
            className="quiet-button"
            onClick={() => onChange({ ...def, actions: def.actions.filter((a) => a.id !== current.id) })}
          >
            {t('Remove action', 'Удалить действие')}
          </button>
        </div>
      )}
    </section>
  );
}

function EffectEditor({
  effect,
  set,
  remove,
  fields,
  states,
  hasTarget,
  t,
}: {
  effect: RuleEffect;
  set: (v: RuleEffect) => void;
  remove: () => void;
  fields: EditorProps['form']['fields'];
  states: RulesetDefinition['states'];
  hasTarget: boolean;
  t: T;
}) {
  const kinds: Record<RuleEffect['type'], string> = {
    message: t('Journal message', 'Запись в журнал'),
    resource: t('Adjust resource', 'Изменить ресурс'),
    set: t('Set field', 'Задать поле'),
    addState: t('Add state', 'Присвоить состояние'),
    removeState: t('Remove state', 'Снять состояние'),
  };
  const choices = (type: 'set' | 'resource') =>
    fields.filter((f) => (type === 'resource' ? f.kind === 'resource' : f.kind !== 'derived'));
  function change(type: RuleEffect['type']) {
    if (type === 'addState' || type === 'removeState') set({ type, stateId: states[0]!.id });
    else if (type === 'message') set({ type, text: t('Action completed', 'Действие выполнено') });
    else set({ type, fieldId: choices(type)[0]!.id, value: { op: 'literal', value: 1 } });
  }
  return (
    <fieldset className="rules-effect">
      <legend>{t('Effect', 'Эффект')}</legend>
      <FieldLabel label={t('Effect type', 'Тип эффекта')}>
        <select value={effect.type} onChange={(e) => change(e.target.value as RuleEffect['type'])}>
          {(Object.keys(kinds) as RuleEffect['type'][]).map((k) => (
            <option
              key={k}
              value={k}
              disabled={
                k === 'resource' || k === 'set'
                  ? !choices(k).length
                  : (k === 'addState' || k === 'removeState') && !states.length
              }
            >
              {kinds[k]}
            </option>
          ))}
        </select>
      </FieldLabel>
      {effect.type === 'message' && (
        <FieldLabel label={t('Message', 'Сообщение')}>
          <input
            maxLength={256}
            value={effect.text}
            onChange={(e) => set({ ...effect, text: e.target.value })}
          />
        </FieldLabel>
      )}
      {'stateId' in effect && (
        <FieldLabel label={t('State', 'Состояние')}>
          <select value={effect.stateId} onChange={(e) => set({ ...effect, stateId: e.target.value })}>
            {states.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </FieldLabel>
      )}
      {'fieldId' in effect && (
        <>
          <FieldLabel label={t('Affected field', 'Изменяемое поле')}>
            <select value={effect.fieldId} onChange={(e) => set({ ...effect, fieldId: e.target.value })}>
              {choices(effect.type).map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </FieldLabel>
          <FormulaEditor
            expr={effect.value}
            set={(value) => set({ ...effect, value })}
            fields={fields}
            states={states}
            scope="effect"
            hasTarget={hasTarget}
            t={t}
            label={t('Effect value', 'Значение эффекта')}
          />
        </>
      )}
      <button type="button" className="quiet-button" onClick={remove}>
        {t('Remove effect', 'Убрать эффект')}
      </button>
    </fieldset>
  );
}
