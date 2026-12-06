import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { characterPersistenceResponses } from '@nri/contracts/character-persistence';
import { ruleActionsResponseSchema, rulePolicyResponseSchema, ruleReplayResponseSchema, ruleRunResponseSchema } from '@nri/contracts/rule-http';
import { api } from '../../services/api';
import './characterRuleActions.css';

type Actions = ReturnType<typeof ruleActionsResponseSchema.parse>;
type Card = ReturnType<typeof characterPersistenceResponses.characters.parse>['items'][number];
type Intent = { path: string; method: 'PUT' | 'POST'; data: Record<string, unknown> };

const english = {
  title: 'Rule actions', action: 'Action', cost: 'Cost', target: 'Target character', choose: 'Choose a character',
  mode: 'Apply effects', calculate: 'Calculate only', confirm: 'Request confirmation', apply: 'Apply automatically',
  execute: 'Run action', retry: 'Retry the same command', accept: 'Confirm effects', journal: 'Action journal',
  replay: 'Verify recorded roll', verified: 'Verified against the published rules', trace: 'Calculation trace',
  policy: 'Campaign automation', automatic: 'Allow automatic effects', difficulty: 'Campaign difficulty',
  save: 'Save policy', conditions: 'Conditions', score: 'Score', outcome: 'Outcome', rolls: 'Dice',
  loading: 'Loading actions…', refresh: 'Refresh actions', denied: 'This action is unavailable with the current permissions.',
  conflict: 'The character or policy changed. Refresh and review the current values.',
  unknown: 'The response was interrupted. Retry to retrieve the same result.', failed: 'The action could not be completed.',
  insufficient: 'The character has insufficient resources.', more: 'More characters', empty: 'No actions have been recorded.',
  circumstances: 'D20 circumstances', advantage: 'Advantage', disadvantage: 'Disadvantage',
  cancelD20: 'Both apply. Roll one D20.',
  armourClass: 'Target’s Armor Class', healthChange: 'Health adjustment · negative for damage',
  spell: 'Spell', chooseSpell: 'Choose a spell',
};
const russian: typeof english = {
  title: 'Действия по правилам', action: 'Действие', cost: 'Стоимость', target: 'Персонаж-цель', choose: 'Выберите персонажа',
  mode: 'Применение эффектов', calculate: 'Только расчёт', confirm: 'С подтверждением', apply: 'Автоматически',
  execute: 'Выполнить действие', retry: 'Повторить ту же команду', accept: 'Подтвердить эффекты', journal: 'Журнал действий',
  replay: 'Проверить бросок', verified: 'Расчёт совпал с опубликованными правилами', trace: 'Ход расчёта',
  policy: 'Автоматизация кампании', automatic: 'Разрешить автоматическое применение', difficulty: 'Сложность кампании',
  save: 'Сохранить политику', conditions: 'Состояния', score: 'Итог', outcome: 'Исход', rolls: 'Кубики',
  loading: 'Загрузка действий…', refresh: 'Обновить действия', denied: 'Действие недоступно с текущими правами.',
  conflict: 'Персонаж или политика изменились. Обновите данные и проверьте значения.',
  unknown: 'Ответ прервался. Повторите команду, чтобы получить тот же результат.', failed: 'Не удалось выполнить действие.',
  insufficient: 'У персонажа недостаточно ресурса.', more: 'Ещё персонажи', empty: 'В журнале пока нет действий.',
  circumstances: 'Условия броска D20', advantage: 'Преимущество', disadvantage: 'Помеха',
  cancelD20: 'Оба условия действуют. Бросаем один D20.',
  armourClass: 'Класс брони цели', healthChange: 'Изменение здоровья · урон со знаком минус',
  spell: 'Заклинание', chooseSpell: 'Выберите заклинание',
};

export function CharacterRuleActions({ path, revision, manager, disabled, refresh, onCommitted, requestedAction }: {
  path: string; revision: number; manager: boolean; disabled: boolean; refresh: number; onCommitted: () => void;
  requestedAction?: { id: string; sequence: number } | undefined;
}) {
  const { i18n } = useTranslation();
  const copy = i18n.language.startsWith('ru') ? russian : english;
  const endpoint = path + '/rule-actions';
  const characterList = path.slice(0, path.lastIndexOf('/'));
  const campaign = characterList.slice(0, characterList.lastIndexOf('/'));
  const [replay, setReplay] = useState<ReturnType<typeof ruleReplayResponseSchema.parse> | null>(null);
  const [book, setBook] = useState<Actions | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [actionId, setActionId] = useState('');
  const [mode, setMode] = useState('');
  const [advantage, setAdvantage] = useState(false);
  const [disadvantage, setDisadvantage] = useState(false);
  const [targetId, setTargetId] = useState('');
  const [manualDifficulty, setManualDifficulty] = useState('');
  const [spellId, setSpellId] = useState('');
  const [cards, setCards] = useState<Card[]>([]);
  const [page, setPage] = useState('');
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState<Intent | null>(null);
  const command = useRef<AbortController | null>(null);
  const actionPicker = useRef<HTMLSelectElement | null>(null);
  const appliedShortcut = useRef<number | null>(null);
  const action = book?.actions.find((item) => item.id === actionId) ?? book?.actions[0];
  const targetField = action?.targetFieldId;
  const target = cards.find((item) => item.id === targetId);
  const needsArmour = action?.manualDifficulty === 'armour-class';
  const needsHealth = action?.manualDifficulty === 'health';
  const difficultyValue = Number(manualDifficulty);
  const validDifficulty = !action?.manualDifficulty || Boolean(manualDifficulty.trim()) && Number.isInteger(difficultyValue) &&
    (needsArmour ? difficultyValue >= 0 && difficultyValue <= 50 : difficultyValue !== 0 && Math.abs(difficultyValue) <= 400);
  const validSpell = !action?.spells || action.spells.some(spell => spell.id === spellId);
  useEffect(() => {
    const controller = new AbortController();
    void api(endpoint, { signal: controller.signal }).then((raw) => {
      if (!controller.signal.aborted) setBook(ruleActionsResponseSchema.parse(raw));
    }).catch((cause: Error) => {
      if (!controller.signal.aborted) { setBook(null); setError(cause.message); }
    });
    return () => controller.abort();
  }, [endpoint, revision, refresh, attempt]);
  useEffect(() => {
    if (!targetField) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ limit: '100' });
    if (page) params.set('cursor', page);
    void api(path + '/rule-targets?' + params, { signal: controller.signal }).then((raw) => {
      if (controller.signal.aborted) return;
      const result = characterPersistenceResponses.characters.parse(raw);
      const items = result.items.filter((item) => !item.archivedAt);
      setCards((old) => page ? [...old.filter((v) => !items.some((item) => item.id === v.id)), ...items] : items);
      setNext(result.nextCursor);
    }).catch((cause: Error) => {
      if (!controller.signal.aborted) { setCards([]); setNext(null); setError(cause.message); }
    });
    return () => controller.abort();
  }, [path, targetField, page, refresh, attempt]);
  useEffect(() => () => command.current?.abort(), []);

  function chooseAction(id: string) {
    setActionId(id); setTargetId(''); setPage(''); setMode('');
    setAdvantage(false); setDisadvantage(false);
    setManualDifficulty(''); setSpellId('');
  }
  useEffect(() => {
    if (!requestedAction || appliedShortcut.current === requestedAction.sequence || busy || retry || disabled ||
        !book?.actions.some(action => action.id === requestedAction.id)) return;
    appliedShortcut.current = requestedAction.sequence;
    chooseAction(requestedAction.id);
    actionPicker.current?.focus();
  }, [requestedAction, book, busy, retry, disabled]);

  async function verify(id: string) {
    if (command.current || !manager) return;
    const controller = new AbortController();
    command.current = controller;
    setBusy(true);
    setReplay(null);
    setError('');
    try {
      const raw = await api(endpoint + '/' + id + '/replay', { signal: controller.signal });
      if (!controller.signal.aborted) setReplay(ruleReplayResponseSchema.parse(raw));
    } catch (cause) {
      if (!controller.signal.aborted) setError((cause as Error).message);
    } finally {
      if (command.current === controller) command.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function send(intent: Intent) {
    if (command.current) return;
    const controller = new AbortController();
    command.current = controller;
    setBusy(true); setError('');
    try {
      const raw = await api(intent.path, { method: intent.method, body: JSON.stringify(intent.data),
        recoverable: true, signal: controller.signal });
      if (controller.signal.aborted) return;
      if (intent.method === 'PUT') rulePolicyResponseSchema.parse(raw);
      else ruleRunResponseSchema.parse(raw);
      setRetry(null);
      setAttempt((value) => value + 1);
      onCommitted();
    } catch (cause) {
      if (controller.signal.aborted) return;
      const code = (cause as Error).message;
      setError(code);
      setRetry(code === 'OUTCOME_UNKNOWN' ? intent : null);
      if (['FORBIDDEN', 'NOT_FOUND', 'UNAUTHENTICATED'].includes(code)) setBook(null);
      if (code === 'REVISION_CONFLICT') onCommitted();
    } finally {
      if (command.current === controller) command.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const reason = error === 'OUTCOME_UNKNOWN' ? copy.unknown : error === 'REVISION_CONFLICT' ? copy.conflict
    : ['FORBIDDEN', 'NOT_FOUND', 'UNAUTHENTICATED'].includes(error) ? copy.denied
    : error.includes('RESOURCE') ? copy.insufficient : copy.failed;
  const automatic = Boolean(book?.policy.automatic && action?.automation === 'auto');
  const defaultMode = automatic ? 'apply' : action?.automation === 'calculate' ? 'calculate' : 'confirm';
  const chosenMode = mode === 'apply' && !automatic ? defaultMode : mode || defaultMode;
  return <section className="sheet-rule-actions" aria-label={copy.title}>
    <h3>{copy.title}</h3>
    {error && <p role="alert">{reason} <button type="button" className="quiet-button" onClick={() => {
      setError(''); setAttempt((value) => value + 1);
    }}>{copy.refresh}</button></p>}
    {retry && <button className="button primary" disabled={busy} onClick={() => void send(retry)}>{copy.retry}</button>}
    {!book && !error && <p role="status">{copy.loading}</p>}
    {book && <>
      {book.conditions.length > 0 && <p>{copy.conditions} · {book.conditions.join(', ')}</p>}
      {action && <fieldset className="rules-command" disabled={disabled || busy || Boolean(retry)}>
        <label className="rules-action-selector">{copy.action}<select ref={actionPicker} aria-label={copy.action} value={action.id}
          onChange={(e) => chooseAction(e.target.value)}>
          {book.actions.map((entry) => <option value={entry.id} key={entry.id}>{entry.label}</option>)}
        </select></label>
        {action.description && <p>{action.description}</p>}
        {action.d20 && <div className="sheet-d20-circumstances" role="group" aria-label={copy.circumstances}>
          <label><input type="checkbox" checked={advantage} onChange={(event) => setAdvantage(event.target.checked)} />{copy.advantage}</label>
          <label><input type="checkbox" checked={disadvantage} onChange={(event) => setDisadvantage(event.target.checked)} />{copy.disadvantage}</label>
          {advantage && disadvantage && <p role="status">{copy.cancelD20}</p>}
        </div>}
        {action.costs.length > 0 && <p>{copy.cost} · {action.costs.map((c) => c.label + ' ' + c.amount).join(', ')}</p>}
        {(needsArmour || needsHealth) && <label>{needsArmour ? copy.armourClass : copy.healthChange}
          <input type="number" step="1" min={needsArmour ? 0 : -400} max={needsArmour ? 50 : 400}
            aria-label={needsArmour ? copy.armourClass : copy.healthChange}
            value={manualDifficulty} onChange={(e) => setManualDifficulty(e.target.value)} />
        </label>}
        {action.spells && <label>{copy.spell}
          <select aria-label={copy.spell} value={validSpell ? spellId : ''} onChange={(e) => setSpellId(e.target.value)}>
            <option value="">{copy.chooseSpell}</option>
            {action.spells.map(spell => <option key={spell.id} value={spell.id}>{spell.label}</option>)}
          </select>
        </label>}
        {targetField && <label>{copy.target}<select value={targetId} onChange={(e) => setTargetId(e.target.value)}>
          <option value="">{copy.choose}</option>{cards.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>{next && <button type="button" onClick={() => setPage(next)}>{copy.more}</button>}</label>}
        {!action.d20 && <label>{copy.mode}<select aria-label={copy.mode} value={chosenMode} onChange={(e) => setMode(e.target.value)}>
          <option value="calculate">{copy.calculate}</option>
          {action.automation !== 'calculate' && <option value="confirm">{copy.confirm}</option>}
          {automatic && <option value="apply">{copy.apply}</option>}
        </select></label>}
        <button type="button" className="button primary" disabled={Boolean(targetField && !target) || !validDifficulty || !validSpell}
          onClick={() => void send({ path: endpoint, method: 'POST', data: { actionId: action.id, expectedRevision: revision, mode: chosenMode,
            ...(action.d20 && { d20: { advantage, disadvantage } }),
            ...(action.manualDifficulty && { difficulty: difficultyValue }),
            ...(action.spells && { spellId }),
            ...(targetField && target && { targetCharacterId: target.id, expectedTargetRevision: target.revision }) } })}>{copy.execute}</button>
      </fieldset>}
      {manager && <details><summary>{copy.policy}</summary><form key={book.policy.revision} onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        void send({ path: campaign + '/rule-policy', method: 'PUT', data: { expectedRevision: book.policy.revision,
          automatic: fields.has('automatic'), difficulty: Number(fields.get('difficulty')) } });
      }}><fieldset disabled={disabled || busy || Boolean(retry)}>
        <label><input type="checkbox" name="automatic" defaultChecked={book.policy.automatic} />{copy.automatic}</label>
        <label>{copy.difficulty}<input type="number" step="1" name="difficulty" required defaultValue={book.policy.difficulty ?? 0} /></label>
        <button className="button secondary">{copy.save}</button>
      </fieldset></form></details>}
      <h4>{copy.journal}</h4>
      {!book.history.length && <p className="muted">{copy.empty}</p>}
      {book.history.map((run) => <article key={run.id}><strong>{run.label}</strong><p>{run.summary}</p>
        {run.rolls.length > 0 && <p>{copy.rolls} · {run.rolls.map((roll) => 'D' + roll.sides + ' → ' + roll.value).join(', ')}</p>}
        {run.d20 && (run.d20.advantage || run.d20.disadvantage) && <p>
          {run.d20.advantage && run.d20.disadvantage ? copy.cancelD20 : run.d20.advantage ? copy.advantage : copy.disadvantage}
        </p>}
        {run.messages.map((message, index) => <p key={index}>{message}</p>)}
        {run.status === 'pending' && <button className="button secondary" disabled={disabled || busy || Boolean(retry)}
          onClick={() => void send({ path: endpoint + '/' + run.id + '/confirm', method: 'POST',
            data: { expectedRevision: run.expectedRevision } })}>{copy.accept}</button>}
        {manager && <button className="quiet-button" type="button" disabled={busy}
          onClick={() => void verify(run.id)}>{copy.replay}</button>}
        {manager && replay?.run.id === run.id && <details open>
          <summary>{copy.verified}</summary>
          <p>{run.pin.packageId} · {run.pin.version} · {copy.score} {replay.result.score}</p>
          <ol aria-label={copy.trace}>{replay.result.trace.map((item, index) =>
            <li key={index}>{item.op} {item.fieldId} → {String(item.value)}</li>)}</ol>
        </details>}
      </article>)}
    </>}
  </section>;
}
