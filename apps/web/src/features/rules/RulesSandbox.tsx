import { rulesetSandboxResponseSchema } from '@nri/contracts/rule-http';
import { useMemo, useState } from 'react';
import {
  defaultRuleValues,
  evaluateRuleFields,
  type RuleForm,
  type RuleValues,
  type RulesetDefinition,
} from '@nri/contracts/rules';
import { api } from '../../services/api';
import { Empty, FieldLabel, messageFor, type T } from './rulesUi';
import { expressionText, operationLabel } from './FormulaEditor';

type SandboxResult = ReturnType<typeof rulesetSandboxResponseSchema.parse>;
function sandboxError(error: unknown, t: T) {
  if (!(error instanceof Error)) return messageFor('', t);
  if (!Array.isArray(error.cause)) return messageFor(error.message, t);
  const causes: Record<string, string> = {
    ACTION_UNAVAILABLE: 'Не выполнено условие доступности действия.',
    INSUFFICIENT_RESOURCE: 'Для действия недостаточно ресурса.',
    EFFECT_OUT_OF_RANGE: 'Эффект вывел бы значение за допустимый диапазон.',
    MISSING_TARGET: 'Проверьте значение параметра цели.',
    INVALID_VALUE: 'Значение вне допустимого диапазона или имеет неверный тип.',
    INVALID_STATE: 'Обнаружено неизвестное или повторяющееся состояние.',
    DIVISION_BY_ZERO: 'Деление на ноль.',
    BUDGET_EXCEEDED: 'Превышен бюджет вычисления.',
  };
  const messages = error.cause.slice(0, 12).flatMap((d) => {
    if (
      !d ||
      typeof d.code !== 'string' ||
      typeof d.message !== 'string' ||
      !Array.isArray(d.path) ||
      !d.path.every((part: unknown) => typeof part === 'string' || typeof part === 'number')
    )
      return [];
    return [d.path.join(' › ') + ' · ' + t(d.message, causes[d.code] ?? d.message)];
  });
  return messages.join(' / ') || messageFor(error.message, t);
}
export function RulesSandbox({ def, form, t }: { def: RulesetDefinition; form: RuleForm; t: T }) {
  const available = def.actions.filter((a) => a.formId === form.id);
  const [values, setValues] = useState<RuleValues>(() => defaultRuleValues(form));
  const [states, setStates] = useState<string[]>([]);
  const [id, setId] = useState(available[0]?.id ?? '');
  const action = available.find((a) => a.id === id) ?? available[0];
  const [difficulty, setDifficulty] = useState(action?.difficulty ?? 0);
  const [target, setTarget] = useState(0);
  const [seed, setSeed] = useState(() => crypto.getRandomValues(new Uint32Array(1))[0]!);
  const [trials, setTrials] = useState(100);
  const [last, setLast] = useState<SandboxResult | null>(null);
  const [initial, setInitial] = useState<{
    values: RuleValues;
    states: string[];
    difficulty: number;
    target: number;
    seed: number;
  } | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [pending, setPending] = useState(false),
    [error, setError] = useState('');
  async function run(simulate: boolean, replay = false) {
    if (!action || pending) return;
    const input = replay && initial ? initial : { values, states, difficulty, target, seed };
    setPending(true);
    setError('');
    try {
      const data = rulesetSandboxResponseSchema.parse(
        await api<unknown>('/api/rulesets/sandbox', {
          method: 'POST',
          body: JSON.stringify({
            definition: def,
            formId: form.id,
            actionId: action.id,
            values: input.values,
            states: input.states,
            difficulty: input.difficulty,
            ...(action.targetFieldId ? { target: input.target } : {}),
            seed: input.seed,
            ...(simulate ? { iterations: trials } : {}),
          }),
        })
      );
      setLast(data);
      setInitial(input);
      if (!simulate) {
        setValues(data.result.values);
        setStates(data.result.states);
      }
      setHistory((log) =>
        [
          action.label +
            ' · ' +
            data.result.score +
            ' · ' +
            (action.outcomes.find((o) => o.id === data.result.outcomeId)?.label ?? data.result.outcomeId),
          ...log,
        ].slice(0, 8)
      );
    } catch (e) {
      setError(sandboxError(e, t));
    } finally {
      setPending(false);
    }
  }
  function reset() {
    setValues(defaultRuleValues(form));
    setStates([]);
    setLast(null);
    setHistory([]);
    setInitial(null);
    setError('');
  }
  const out = last?.result;
  const derived = useMemo(() => evaluateRuleFields(def, form.id, values), [def, form.id, values]);
  const outcome = action?.outcomes.find((item) => item.id === out?.outcomeId);
  const display = (v: string | number | boolean | undefined) =>
    typeof v === 'boolean' ? (v ? t('Yes', 'Да') : t('No', 'Нет')) : String(v ?? '—');
  return (
    <section className="rules-sandbox">
      <p>
        {t(
          'Runs use a temporary character. Its resources and states can be reset after every check.',
          'Проверки используют временного персонажа. Его ресурсы и состояния можно сбросить после любого испытания.'
        )}
      </p>
      <fieldset disabled={pending} className="rules-sandbox-controls">
        <div className="rules-section-heading">
          <h3>{form.label}</h3>
          <button type="button" className="quiet-button" disabled={pending} onClick={reset}>
            {t('Reset test character', 'Сбросить персонажа')}
          </button>
        </div>
        <div className="rules-inputs">
          {form.fields
            .filter((f) => f.kind !== 'derived')
            .map((f) => (
              <FieldLabel key={f.id} label={f.label}>
                {'min' in f ? (
                  <input
                    type="number"
                    min={f.min}
                    max={f.max}
                    value={Number(values[f.id] ?? f.default)}
                    onChange={(e) => setValues({ ...values, [f.id]: Number(e.target.value) })}
                  />
                ) : f.kind === 'custom' && f.valueType === 'boolean' ? (
                  <input
                    type="checkbox"
                    checked={values[f.id] === true}
                    onChange={(e) => setValues({ ...values, [f.id]: e.target.checked })}
                  />
                ) : f.kind === 'custom' && f.valueType === 'choice' ? (
                  <select
                    value={String(values[f.id] ?? f.default)}
                    onChange={(e) => setValues({ ...values, [f.id]: e.target.value })}
                  >
                    {f.options.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={String(values[f.id] ?? '')}
                    onChange={(e) => setValues({ ...values, [f.id]: e.target.value })}
                  />
                )}
              </FieldLabel>
            ))}
        </div>
        {derived.ok && Object.keys(derived.value).length > 0 && (
          <dl className="rules-book-info">
            {Object.entries(derived.value).map(([fieldId, value]) => (
              <div key={fieldId}>
                <dt>{form.fields.find((f) => f.id === fieldId)?.label ?? fieldId}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {def.states.length > 0 && (
          <fieldset>
            <legend>{t('Character states', 'Состояния персонажа')}</legend>
            {def.states.map((s) => (
              <label key={s.id} className="rules-check">
                <input
                  type="checkbox"
                  checked={states.includes(s.id)}
                  onChange={(e) =>
                    setStates(e.target.checked ? [...states, s.id] : states.filter((k) => k !== s.id))
                  }
                />
                {s.label}
              </label>
            ))}
          </fieldset>
        )}
        {!action ? (
          <Empty icon="dice">
            {t(
              'Add an action to test a check or sample an outcome distribution.',
              'Добавьте действие для проверки бросков и распределения исходов.'
            )}
          </Empty>
        ) : (
          <>
            <div className="rules-inputs">
              <FieldLabel label={t('Test action', 'Испытываемое действие')}>
                <select
                  value={action.id}
                  onChange={(e) => {
                    setId(e.target.value);
                    setDifficulty(available.find((v) => v.id === e.target.value)!.difficulty);
                    setLast(null);
                    setInitial(null);
                  }}
                >
                  {available.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </FieldLabel>
              <FieldLabel label={t('Test difficulty', 'Тестовая сложность')}>
                <input
                  type="number"
                  value={difficulty}
                  onChange={(e) => setDifficulty(Number(e.target.value))}
                />
              </FieldLabel>
              {action.targetFieldId && (
                <FieldLabel label={t('Target parameter', 'Параметр цели')}>
                  <input type="number" value={target} onChange={(e) => setTarget(Number(e.target.value))} />
                </FieldLabel>
              )}
              <FieldLabel label={t('Replay seed', 'Зерно повтора')}>
                <input
                  type="number"
                  min={0}
                  max={4294967295}
                  value={seed}
                  onChange={(e) => setSeed(Number(e.target.value))}
                />
              </FieldLabel>
            </div>
            <div className="rules-row">
              <button
                type="button"
                className="button primary"
                disabled={pending}
                onClick={() => void run(false)}
              >
                {t('Run check', 'Выполнить проверку')}
              </button>
              {initial && (
                <button
                  type="button"
                  className="button secondary"
                  disabled={pending}
                  onClick={() => void run(false, true)}
                >
                  {t('Replay check', 'Воспроизвести проверку')}
                </button>
              )}
            </div>
            <div className="rules-inputs">
              <FieldLabel label={t('Trials', 'Число испытаний')}>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={trials}
                  onChange={(e) => setTrials(Number(e.target.value))}
                />
              </FieldLabel>
              <button
                type="button"
                className="button secondary"
                disabled={pending || !Number.isInteger(trials) || trials < 1 || trials > 200}
                onClick={() => void run(true)}
              >
                {t('Run simulation', 'Запустить моделирование')}
              </button>
            </div>
          </>
        )}
      </fieldset>
      {error && (
        <p role="alert" className="rules-error">
          {error}
        </p>
      )}
      {pending && <p role="status">{t('Running checks…', 'Выполняются проверки…')}</p>}
      {out && (
        <div className="rules-result">
          <h3>{t('Check result', 'Результат проверки')}</h3>
          <output>
            {out.score} · {outcome?.label ?? out.outcomeId}
          </output>
          {out.rolls.length > 0 && (
            <p>
              {t('Dice', 'Кубики')} · {out.rolls.map((r) => 'd' + r.sides + ' → ' + r.value).join(', ')}
            </p>
          )}
          {out.messages.map((m, i) => (
            <p key={i}>{m}</p>
          ))}
          {outcome?.when && (
            <p>
              {t('Outcome condition', 'Условие исхода')} ·{' '}
              {expressionText(outcome.when, form.fields, def.states, t)}
            </p>
          )}
          {out.effects.some((e) => e.type !== 'message') && (
            <dl className="rules-book-info">
              {out.effects
                .filter((e) => e.type !== 'message')
                .map((e, i) => (
                  <div key={i}>
                    <dt>
                      {form.fields.find((f) => f.id === e.id)?.label ??
                        def.states.find((s) => s.id === e.id)?.label ??
                        e.id}
                    </dt>
                    <dd>
                      {display(e.before)} → {display(e.after)}
                    </dd>
                  </div>
                ))}
            </dl>
          )}
          <details>
            <summary>{t('Calculation trace', 'Трассировка вычислений')}</summary>
            {out.dice.map((die, i) => (
              <p key={i}>
                d{die.sides} · {t('Initial rolls', 'Исходные броски')} {die.initial.join(', ')} ·{' '}
                {t('After rerolls', 'После перебросов')} {die.final.join(', ')} · {t('Kept', 'В зачёт')}{' '}
                {die.kept.join(', ')}
              </p>
            ))}
            <ol>
              {out.trace.map((n, i) => (
                <li key={i}>
                  {form.fields.find((f) => f.id === n.fieldId)?.label ?? operationLabel(n.op, t)} →{' '}
                  {display(n.value)}
                </li>
              ))}
            </ol>
          </details>
        </div>
      )}
      {last?.simulation && (
        <section aria-label={t('Simulation results', 'Результаты моделирования')} className="rules-results">
          <h3>{t('Simulation results', 'Результаты моделирования')}</h3>
          <p>
            {t('Sample', 'Выборка')} · {last.simulation.iterations} · {t('Mean', 'Среднее')}{' '}
            {Number(last.simulation.mean.toFixed(2))} · {t('Range', 'Диапазон')} {last.simulation.min}…
            {last.simulation.max}
          </p>
          {Object.entries(last.simulation.outcomes).map(([outcome, count]) => (
            <div key={outcome} className="rules-frequency">
              <span>{action?.outcomes.find((o) => o.id === outcome)?.label ?? outcome}</span>
              <meter min={0} max={last.simulation!.iterations} value={count} />
              <span>
                {count} · {Math.round((count / last.simulation!.iterations) * 100)}%
              </span>
            </div>
          ))}
          <details>
            <summary>{t('Score frequencies', 'Частоты итоговых значений')}</summary>
            {Object.entries(last.simulation.scores)
              .sort(([a], [b]) => Number(a) - Number(b))
              .map(([score, count]) => (
                <div className="rules-frequency" key={score}>
                  <span>{score}</span>
                  <meter min={0} max={last.simulation!.iterations} value={count} />
                  <span>{count}</span>
                </div>
              ))}
          </details>
        </section>
      )}
      {history.length > 1 && (
        <details>
          <summary>{t('Run history', 'История проверок')}</summary>
          <ol>
            {history.map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
