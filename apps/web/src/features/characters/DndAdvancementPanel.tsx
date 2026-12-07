import { useEffect, useRef, useState, type FormEvent } from 'react';
import { dndAbilities, dndAbilitySchema, type DndAbility } from '@nri/contracts/dnd';
import { dndAdvancementDraftViewSchema, dndAdvancementViewSchema, dndFighterSecondLevel, dndFighterThirdLevel, type DndAdvancementChoices, type DndAdvancementCommand, type DndAdvancementDraftView, type DndAdvancementView } from '@nri/contracts/dnd-progression';
import { dndClassProgression } from '@nri/contracts/dnd-class-progression';
import { api } from '../../services/api';
import './dndAdvancement.css';

const english = {
  title: 'Fighter advancement', level: 'Level', next: 'Next level', method: 'Advancement method', milestone: 'Game Master milestone',
  experience: 'Experience points', minimumXp: 'Required experience', healthMethod: 'Hit Point gain', fixed: 'Fixed value (6)',
  roll: 'Server roll (d10)', apply: 'Advance to level', revert: 'Correct by returning to level',
  confirm: (level: number) => `Return the Fighter to level ${level}? The level history will record the correction.`,
  history: 'Level history', returned: 'Returned to level', grown: 'Advanced to level', die: 'Hit Die result', added: 'Hit Points added',
  subclass: 'Fighter subclass', chooseSubclass: 'Choose a Fighter subclass', champion: 'Champion',
  critical: 'Weapon attacks and Unarmed Strikes can critically hit on 19 or 20.',
  athlete: 'Remarkable Athlete gives Advantage on Initiative and Athletics. After a Critical Hit, your GM can resolve immediate movement up to half your speed without Opportunity Attacks.',
  missingSubclass: 'Choose a subclass before advancing.',
  surge: 'Action Surge', openAction: 'Open Action Surge', uses: 'Uses before resting', restored: 'Recovers after a Short or Long Rest.',
  surge2014: 'Adds an action on your turn.', surge2024: 'Adds a non-Magic action on your turn.',
  manual2024: 'Tactical Mind is resolved by the Game Master.',
  pending: 'Loading progression…', retry: 'Retry the same change', reload: 'Refresh advancement',
  conflict: 'The sheet changed. Review the current level before making another change.',
  notEnough: (experience: number) => `Enter at least ${experience} experience points for this level.`,
  interrupted: 'The result is unknown. Retry the same change to keep its original result.',
  error: 'The advancement could not be loaded or saved.',
  success: 'The level history was updated.',
};
const russian: typeof english = {
  title: 'Развитие воина', level: 'Уровень', next: 'Следующий уровень', method: 'Способ повышения', milestone: 'Веха по решению ведущего',
  experience: 'Очки опыта', minimumXp: 'Необходимый опыт', healthMethod: 'Прирост хитов', fixed: 'Фиксированное значение (6)',
  roll: 'Бросок сервера (к10)', apply: 'Повысить до уровня', revert: 'Исправить возвратом к уровню',
  confirm: level => `Вернуть воина на уровень ${level}? Исправление будет записано в историю.`,
  history: 'История уровней', returned: 'Возврат к уровню', grown: 'Повышение до уровня', die: 'Результат кости хитов', added: 'Прирост хитов',
  subclass: 'Подкласс воина', chooseSubclass: 'Выберите подкласс воина', champion: 'Чемпион',
  critical: 'Атаки оружием и безоружные удары могут стать критическими при результате 19 или 20.',
  athlete: 'Выдающийся атлет получает преимущество к инициативе и Атлетике. После крита ведущий может провести немедленное перемещение на половину скорости без провоцирования атак.',
  missingSubclass: 'Перед повышением выберите подкласс.',
  surge: 'Всплеск действий', openAction: 'Открыть Всплеск действий', uses: 'Применений до отдыха', restored: 'Восстанавливается после короткого или продолжительного отдыха.',
  surge2014: 'Даёт ещё одно действие в свой ход.', surge2024: 'Даёт ещё одно немагическое действие в свой ход.',
  manual2024: 'Тактический ум разрешает ведущий.',
  pending: 'Загружаем развитие…', retry: 'Повторить ту же команду', reload: 'Обновить развитие',
  conflict: 'Лист изменился. Перед новой командой проверьте текущий уровень.',
  notEnough: experience => `Для этого уровня требуется не менее ${experience} очков опыта.`,
  interrupted: 'Результат неизвестен. Повторите ту же команду, чтобы получить исходный результат.',
  error: 'Не удалось загрузить или сохранить развитие.',
  success: 'История уровней обновлена.',
};

export function DndAdvancementPanel({ path, revision, level, execution, manager, disabled, ru, onChange, onSurge }: {
  path: string; revision: number; level: number; execution: boolean; manager: boolean; disabled: boolean; ru: boolean;
  onChange: () => void; onSurge: () => void;
}) {
  const copy = ru ? russian : english;
  const endpoint = path + '/advancement';
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<DndAdvancementView | null>(null);
  const [method, setMethod] = useState<'milestone' | 'experience'>('milestone');
  const [experience, setExperience] = useState('');
  const [subclass, setSubclass] = useState<'' | 'champion'>('');
  const [primaryAbility, setPrimaryAbility] = useState<DndAbility | ''>('');
  const [secondaryAbility, setSecondaryAbility] = useState<DndAbility | ''>('');
  const [draft, setDraft] = useState<DndAdvancementDraftView['draft']>(null);
  const [hpMethod, setHpMethod] = useState<'fixed' | 'roll'>('fixed');
  const [error, setError] = useState('');
  const [committed, setCommitted] = useState(false);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<DndAdvancementCommand | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    void Promise.all([api(endpoint, options), execution ? api(endpoint + '/draft', options) : null]).then(([value, saved]) => {
      if (!controller.signal.aborted) {
        const response = dndAdvancementViewSchema.parse(value);
        if (saved) {
          const loaded = dndAdvancementDraftViewSchema.parse(saved).draft;
          setDraft(loaded);
          if (loaded) {
            setMethod(loaded.choices.method.type);
            setExperience(loaded.choices.method.type === 'experience' ? String(loaded.choices.method.total) : '');
            setSubclass(loaded.choices.subclass ?? '');
            setHpMethod(loaded.choices.hitPointsMethod);
            setPrimaryAbility(loaded.choices.abilityIncrease?.[0]?.ability ?? '');
            setSecondaryAbility(loaded.choices.abilityIncrease?.[1]?.ability ?? '');
          }
        }
        setError(current => current === 'REQUEST_FAILED' ? '' : current);
        setView(previous => previous && previous.revision > response.revision ? previous : response);
      }
    }).catch(() => {
      if (!controller.signal.aborted) { setView(null); setError('REQUEST_FAILED'); }
    });
    return () => controller.abort();
  }, [endpoint, execution, open, revision, reload]);

  useEffect(() => () => inFlight.current?.abort(), []);

  async function send(input: DndAdvancementCommand) {
    if (inFlight.current) return;
    const controller = new AbortController();
    inFlight.current = controller;
    setError(''); setBusy(true); setCommitted(false);
    try {
      const result = await api(endpoint, { method: 'POST', body: JSON.stringify(input),
        recoverable: true, signal: controller.signal });
      if (controller.signal.aborted) return;
      setView(dndAdvancementViewSchema.parse(result));
      setPending(null); setCommitted(true); setDraft(null);
      setPrimaryAbility(''); setSecondaryAbility('');
      onChange();
    } catch (reason) {
      if (controller.signal.aborted) return;
      const code = (reason as Error).message;
      setError(code);
      setPending(code === 'OUTCOME_UNKNOWN' ? input : null);
      if (code === 'REVISION_CONFLICT') setReload(attempt => attempt + 1);
    } finally {
      if (inFlight.current === controller) inFlight.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function saveDraft(choices: DndAdvancementChoices) {
    if (!view || inFlight.current) return;
    const controller = new AbortController();
    inFlight.current = controller;
    setBusy(true); setError(''); setCommitted(false);
    try {
      const result = await api(endpoint + '/draft', { method: 'PUT', recoverable: true, signal: controller.signal,
        body: JSON.stringify({ expectedRevision: view.revision, expectedDraftRevision: draft?.revision ?? null, choices }) });
      if (!controller.signal.aborted) setDraft(dndAdvancementDraftViewSchema.parse(result).draft);
    } catch (reason) {
      if (!controller.signal.aborted) {
        const code = (reason as Error).message;
        setError(code);
        if (code === 'REVISION_CONFLICT') setReload(value => value + 1);
      }
    } finally {
      if (inFlight.current === controller) inFlight.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function advance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!view || disabled || busy || pending) return;
    if (execution) void saveDraft(choices);
    else if (manager && (nextLevel !== 3 || subclass))
      void send({ command: 'advance', expectedRevision: view.revision, ...choices });
  }

  const currentLevel = view?.level ?? level;
  const nextLevel = currentLevel < (view?.maximumLevel ?? 2) ? currentLevel + 1 : null;
  const features = view && dndFighterSecondLevel[view.edition];
  const third = view && dndFighterThirdLevel[view.edition];
  const next = view && nextLevel ? dndClassProgression(view.edition, 'fighter', nextLevel) : null;
  const requiredExperience = next?.experience;
  const tr = (en: string, local: string) => ru ? local : en;
  const choices: DndAdvancementChoices = {
    method: method === 'experience' ? { type: 'experience', total: Number(experience) } : { type: 'milestone' },
    hitPointsMethod: hpMethod,
    ...(nextLevel === 3 && subclass && { subclass }),
    ...(next?.decisions.improvement && primaryAbility && { abilityIncrease: secondaryAbility
      ? [{ ability: primaryAbility, points: 1 }, { ability: secondaryAbility, points: 1 }]
      : [{ ability: primaryAbility, points: 2 }] }),
  };
  const draftReady = draft?.characterRevision === view?.revision && JSON.stringify(draft?.choices) === JSON.stringify(choices);
  const draftIssues = {
    SUBCLASS_REQUIRED: copy.missingSubclass,
    ABILITY_INCREASE_REQUIRED: tr('Choose an ability increase to continue.', 'Выберите повышение характеристик.'),
    ABILITY_LIMIT: tr('The chosen increase exceeds 20.', 'Выбранное повышение превышает предел 20.'),
    INSUFFICIENT_EXPERIENCE: copy.notEnough(requiredExperience ?? 0),
    INVALID_ACTION_INPUT: copy.error, REVISION_CONFLICT: copy.conflict,
  };
  const abilityLabels = { strength: 'Сила', dexterity: 'Ловкость', constitution: 'Телосложение',
    intelligence: 'Интеллект', wisdom: 'Мудрость', charisma: 'Харизма' };
  const message = error === 'REVISION_CONFLICT' || error === 'INVALID_TRANSITION' ? copy.conflict
    : error === 'OUTCOME_UNKNOWN' ? copy.interrupted : error === 'INSUFFICIENT_EXPERIENCE' && requiredExperience ?
      copy.notEnough(requiredExperience) : error === 'SUBCLASS_REQUIRED' ? copy.missingSubclass
      : error === 'ADVANCEMENT_DRAFT_STALE' ? tr('This preview changed. Save it again before confirming.', 'План изменился. Сохраните его ещё раз перед подтверждением.')
      : error === 'ADVANCEMENT_HAS_DEPENDENCIES' ? tr('A later edit changed an ability from this level. Review the sheet before correcting it.',
        'Поздняя правка изменила характеристику этого уровня. Сверьте лист перед исправлением.')
      : copy.error;

  return <section className="dnd-advancement" aria-label={copy.title}>
    <details onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>{copy.title}<span>{copy.level} {currentLevel}</span></summary>
      {!view && !error && <p role="status">{copy.pending}</p>}
      {error && <div role="alert">{message} {!pending && <button className="quiet-button" type="button" onClick={() => {
        setError(''); setReload(attempt => attempt + 1);
      }}>{copy.reload}</button>}</div>}
      {pending && <button className="button secondary" type="button" disabled={disabled || busy} onClick={() => void send(pending)}>{copy.retry}</button>}
      {committed && <p role="status">{copy.success}</p>}
      {view && features && <>
        {nextLevel && <p>{copy.next} {nextLevel} · {copy.minimumXp} {requiredExperience}</p>}
        {nextLevel && (manager || execution) && <form onSubmit={advance}>
          <fieldset disabled={disabled || busy || Boolean(pending)}>
            <label>{copy.method}<select value={method} onChange={event => {
              setMethod(event.currentTarget.value === 'experience' ? 'experience' : 'milestone');
            }}><option value="milestone">{copy.milestone}</option><option value="experience">{copy.experience}</option></select></label>
            {method === 'experience' && <label>{copy.experience}<input required type="number" min={0} step={1} max={10000000}
              value={experience} onChange={event => setExperience(event.currentTarget.value)} /></label>}
            <label>{copy.healthMethod}<select value={hpMethod} onChange={event => setHpMethod(event.currentTarget.value === 'roll' ? 'roll' : 'fixed')}>
              <option value="fixed">{copy.fixed}</option><option value="roll">{copy.roll}</option>
            </select></label>
            {nextLevel === 3 && <label>{copy.subclass}<select required={!execution} value={subclass}
              onChange={event => setSubclass(event.currentTarget.value === 'champion' ? 'champion' : '')}>
              <option value="">{copy.chooseSubclass}</option><option value="champion">{copy.champion}</option>
            </select></label>}
            {execution && next?.decisions.improvement && <>
              <label>{tr('Ability increase', 'Повышение характеристики')}
                <select value={primaryAbility} onChange={event => {
                  const value = dndAbilitySchema.safeParse(event.currentTarget.value);
                  setPrimaryAbility(value.success ? value.data : '');
                  setSecondaryAbility('');
                }}>
                  <option value="">{tr('Choose an ability', 'Выберите характеристику')}</option>
                  {dndAbilitySchema.options.map(ability => <option key={ability} value={ability}>{ru ? abilityLabels[ability] : dndAbilities[ability]}</option>)}
                </select>
              </label>
              <label>{tr('Optional second ability', 'Вторая характеристика по желанию')}
                <select value={secondaryAbility} disabled={!primaryAbility} onChange={event => {
                  const value = dndAbilitySchema.safeParse(event.currentTarget.value);
                  setSecondaryAbility(value.success ? value.data : '');
                }}>
                  <option value="">{tr('+2 to the first ability', '+2 к первой характеристике')}</option>
                  {dndAbilitySchema.options.filter(ability => ability !== primaryAbility).map(ability =>
                    <option key={ability} value={ability}>{ru ? abilityLabels[ability] : dndAbilities[ability]} · +1</option>)}
                </select>
              </label>
            </>}
            <button type="submit" className="button primary">{execution
              ? tr('Save draft and preview', 'Сохранить черновик и расчёт') : copy.apply + ' ' + nextLevel}</button>
          </fieldset>
        </form>}
        {execution && draft && <div className="dnd-advancement-feature" aria-label={tr('Advancement preview', 'Предпросмотр повышения')}>
          <h4>{tr('Saved advancement plan', 'Черновик повышения сохранён')}</h4>
          <p>{copy.level} {draft.preview.from} → {draft.preview.to}</p>
          {next && <p>{next.features.join(' · ')}</p>}
          <p>{tr('Proficiency bonus', 'Бонус мастерства')} +{draft.preview.proficiencyBefore} → +{draft.preview.proficiencyAfter}</p>
          <p>{tr('Second Wind maximum', 'Предел Второго дыхания')} {draft.preview.secondWindBefore} → {draft.preview.secondWindAfter}</p>
          {draft.preview.hitPointsAfter && <p>{tr('Maximum Hit Points', 'Максимум хитов')} {draft.preview.hitPointsBefore} →
            {' '}{Array.from(new Set(draft.preview.hitPointsAfter)).join('–')}</p>}
          {draft.preview.issue && <p role="status">{draftIssues[draft.preview.issue]}</p>}
          {manager && <button type="button" className="button primary"
            disabled={disabled || busy || Boolean(pending) || !draftReady || Boolean(draft.preview.issue)}
            onClick={() => view && void send({ command: 'advance', expectedRevision: view.revision,
              expectedDraftRevision: draft.revision, ...draft.choices })}>{copy.apply} {draft.preview.to}</button>}
        </div>}
        {execution && currentLevel === 5 && <div className="dnd-advancement-feature">
          <h4>{tr('Extra Attack', 'Дополнительная атака')}</h4>
          <p>{tr('When you take the Attack action, roll two weapon attacks. The Game Master tracks this manually.',
            'Действие «Атака» даёт два броска оружием. Ведущий учитывает их вручную.')}</p>
        </div>}
        {currentLevel > 1 && <div className="dnd-advancement-feature">
          <h4>{copy.surge}</h4>
          <p>{features.additionalMagicAction ? copy.surge2014 : copy.surge2024} {copy.restored}</p>
          <p>{copy.uses} <output>{view.actionSurge} / 1</output></p>
          {features.tacticalMind && <p>{copy.manual2024}</p>}
          <button type="button" className="button secondary" disabled={disabled || busy || Boolean(pending) || !view.actionSurge}
            onClick={onSurge}>{copy.openAction}</button>
          {manager && <button type="button" className="quiet-button" disabled={disabled || busy || Boolean(pending)} onClick={() => {
            if (window.confirm(copy.confirm(currentLevel - 1))) void send({ command: 'revert', expectedRevision: view.revision });
          }}>{copy.revert} {currentLevel - 1}</button>}
        </div>}
        {view.subclass === 'champion' && <div className="dnd-advancement-feature">
          <h4>{copy.champion}</h4>
          <p>{copy.critical}</p>
          {third?.remarkableAthlete && <p>{copy.athlete}</p>}
        </div>}
        {view.history.length > 0 && <div aria-label={copy.history} role="group">
          <h4>{copy.history}</h4>
          <ol>{view.history.map(({ revision, record, createdAt }) => <li key={revision}>
            <strong>{record.command === 'advance' ? `${copy.grown} ${record.level ?? 2}` : `${copy.returned} ${record.level ?? 1}`}</strong>
            <time dateTime={createdAt}>{Intl.DateTimeFormat(ru ? 'ru' : 'en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(createdAt))}</time>
            {record.command === 'advance' && <p>{record.method.type === 'milestone' ? copy.milestone : `${copy.experience} ${record.method.total}`} · {copy.die} {record.die} · {copy.added} +{record.hitPointsAdded}{record.subclass && ` · ${copy.champion}`}</p>}
          </li>)}</ol>
        </div>}
      </>}
    </details>
  </section>;
}
