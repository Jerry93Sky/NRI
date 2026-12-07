import { useEffect, useRef, useState } from 'react';
import { dndConcentrationResponseSchema, type DndConcentrationCommand, type DndConcentrationView } from '@nri/contracts/rule-http';
import { api } from '../../services/api';
import { dndOptionName } from './dndPresentationCopy';

const labels = {
  en: { title: 'Concentration', none: 'No spell maintained', end: 'End concentration', save: 'Roll Constitution save',
    damage: 'Damage source', dc: 'DC', maintain: 'GM keeps concentration', fail: 'GM ends concentration', refresh: 'Refresh concentration',
    stale: 'Concentration changed. Refresh and retry.', unknown: 'Response interrupted. Repeat the same decision to recover it.',
    unavailable: 'Concentration is unavailable.', passed: 'Maintained', failed: 'Lost', cancelled: 'Cancelled', armour: 'AC' },
  ru: { title: 'Концентрация', none: 'Нет поддерживаемого заклинания', end: 'Прекратить концентрацию', save: 'Бросить спасбросок Телосложения',
    damage: 'Источник урона', dc: 'Сл', maintain: 'Ведущий сохраняет концентрацию', fail: 'Ведущий прекращает концентрацию', refresh: 'Обновить концентрацию',
    stale: 'Состояние изменилось. Обновите концентрацию и повторите.', unknown: 'Ответ прервался. Повторите то же решение, чтобы восстановить результат.',
    unavailable: 'Концентрация недоступна.', passed: 'Сохранена', failed: 'Потеряна', cancelled: 'Отменён', armour: 'КД' },
};
const spellName = (id: string, ru: boolean) => dndOptionName(id, id === 'hunters-mark' ? 'Hunter’s Mark' :
  id.split('-').map(word => `${word.charAt(0).toUpperCase()}${word.slice(1)}`).join(' '), ru);

function useConcentration(path: string, version: number) {
  const [view, setView] = useState<DndConcentrationView | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void api(path + '/concentration', { signal: controller.signal }).then(raw => {
      if (!controller.signal.aborted) { setView(dndConcentrationResponseSchema.parse(raw)); setError(''); }
    }).catch((reason: Error) => { if (!controller.signal.aborted) { setView(null); setError(reason.message); } });
    return () => controller.abort();
  }, [path, version, attempt]);
  return { view, setView, error, setError, refresh: () => setAttempt(value => value + 1) };
}

export function DndConcentrationBadge({ path, version, ru }: { path: string; version: number; ru: boolean }) {
  const { view } = useConcentration(path, version);
  if (!view?.active) return null;
  const text = labels[ru ? 'ru' : 'en'];
  return <small className="token-character-armour">{text.title} · {spellName(view.active.spellId, ru)}
    {view.active.armourBonus && ` · ${text.armour} +${view.active.armourBonus}`}</small>;
}

export function DndConcentrationPanel({ path, version, ru, manager, disabled, onCommitted }: {
  path: string; version: number; ru: boolean; manager: boolean; disabled: boolean; onCommitted: () => void;
}) {
  const state = useConcentration(path, version);
  const command = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const text = labels[ru ? 'ru' : 'en'];
  const active = state.view?.active;
  const pending = state.view?.checks.filter(item => item.status === 'pending') ?? [];
  useEffect(() => () => command.current?.abort(), []);

  async function send(input: DndConcentrationCommand) {
    if (command.current) return;
    const controller = new AbortController();
    command.current = controller;
    setBusy(true);
    state.setError('');
    try {
      const raw = await api(path + '/concentration', {
        method: 'POST', body: JSON.stringify(input), recoverable: true, signal: controller.signal,
      });
      if (!controller.signal.aborted) { state.setView(dndConcentrationResponseSchema.parse(raw)); onCommitted(); }
    } catch (reason) { if (!controller.signal.aborted) state.setError((reason as Error).message); }
    finally {
      if (command.current === controller) command.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <section className="dnd-concentration" aria-label={text.title}>
    <strong>{text.title}</strong>
    {state.error && <p role="alert">{state.error === 'REVISION_CONFLICT' ? text.stale : state.error === 'OUTCOME_UNKNOWN' ? text.unknown : text.unavailable}
      <button className="quiet-button" type="button" onClick={state.refresh}>{text.refresh}</button></p>}
    {state.view && <p>{active ? spellName(active.spellId, ru) : text.none}</p>}
    {active?.armourBonus && <p>{text.armour} +{active.armourBonus}</p>}
    {active && <fieldset disabled={disabled || busy}>
      {pending.map((item, index) => <div key={item.damageRunId}>
        <p>{text.damage} {index + 1} · {item.damage} · {text.dc} {item.difficulty}</p>
        {index === 0 && <div className="character-studio-actions">
          <button type="button" className="button secondary" onClick={() => void send({ action: 'save', activationId: active.activationId,
            damageRunId: item.damageRunId })}>{text.save}</button>
          {manager && [true, false].map(maintain => <button key={String(maintain)} type="button" className="quiet-button"
            onClick={() => void send({ action: 'adjudicate', activationId: active.activationId, damageRunId: item.damageRunId, maintain })}>
            {maintain ? text.maintain : text.fail}</button>)}
        </div>}
      </div>)}
      <button type="button" className="quiet-button" onClick={() => void send({ action: 'end', activationId: active.activationId })}>{text.end}</button>
    </fieldset>}
    {state.view?.checks.filter(item => item.status !== 'pending').slice(0, 3).map(item => <small key={item.damageRunId}>
      {item.status === 'pending' ? '' : text[item.status]} · {text.dc} {item.difficulty}{item.roll !== null && ` · ${ru ? 'к' : 'D'}20 ${item.roll} → ${item.total}`}
    </small>)}
  </section>;
}
