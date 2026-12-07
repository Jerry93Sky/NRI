import { useState } from 'react';
import { rulesMigrationPreviewSchema, rulesMigrationReceiptSchema, type RulesMigrationPlan } from '@nri/contracts/rules-migration';
import type { CharacterPackagePin } from '@nri/contracts/characters';
import { api } from '../../services/api';
import './characterStudio.css';

export function RulesMigrationPanel({ endpoint, ru, onApplied }: { endpoint: string; ru: boolean; onApplied: () => void }) {
  const [plan, setPlan] = useState<RulesMigrationPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState('');
  const [uncertain, setUncertain] = useState(false);
  const [targets, setTargets] = useState<CharacterPackagePin[]>([]);
  const [selectedVersion, setSelectedVersion] = useState('');
  const t = (en: string, ruText: string) => ru ? ruText : en;
  const changes = {
    CHAMPION: t('Champion at Fighter level 3', 'Подкласс «Чемпион» на 3-м уровне воина'),
    ATTACK_CARDS: t('Updated weapon and spell attacks', 'Обновлённые атаки оружием и заклинаниями'),
    UNARMED_STRIKE: t('Champion unarmed strike', 'Безоружный удар Чемпиона'),
    ADVANCEMENT_DRAFT: t('Saved advancement plan and preview', 'Серверный черновик и предпросмотр повышения'),
    ABILITY_INCREASE: t('Fighter ability score increase', 'Повышение характеристик воина'),
    LEVEL_FIVE: t('Fighter level 5 and proficiency bonus', 'Пятый уровень и бонус мастерства воина'),
  };
  const blockers = {
    PENDING_ADMISSIONS: t('Resolve pending character applications', 'Рассмотрите открытые заявки персонажей'),
    UNRESOLVED_ACTIONS: t('Resolve pending rolls and damage proposals', 'Завершите открытые броски и запросы на урон'),
    INCOMPATIBLE_SHEET: t('Character data needs a compatible conversion', 'Для данных персонажа требуется совместимое преобразование'),
    INCOMPATIBLE_ITEM: t('Item has incompatible rules', 'У предмета несовместимые правила'),
  };

  async function load(version = selectedVersion) {
    setBusy(true);
    setConfirmed(false);
    setMessage('');
    setPlan(null);
    try {
      const path = version ? endpoint + '?targetVersion=' + encodeURIComponent(version) : endpoint;
      const result = rulesMigrationPreviewSchema.parse(await api(path));
      setPlan(result.plan);
      setTargets(result.targets ?? []);
      setSelectedVersion(result.plan?.target.version ?? '');
      if (!result.plan) setMessage(t('No supported update is available.', 'Доступного обновления для этого выпуска пока нет.'));
    } catch {
      setMessage(t('Could not prepare an update plan. Try again.', 'Не удалось подготовить план обновления. Попробуйте ещё раз.'));
    } finally { setBusy(false); }
  }

  async function apply() {
    if (!plan || plan.blockers.length || !confirmed || busy) return;
    setBusy(true);
    setMessage('');
    try {
      rulesMigrationReceiptSchema.parse(await api(endpoint, {
        method: 'POST', recoverable: true,
        body: JSON.stringify({ target: plan.target, fingerprint: plan.fingerprint, confirmed: true }),
      }));
      setUncertain(false);
      setMessage(t('Campaign rules updated.', 'Правила кампании обновлены.'));
      setPlan(null);
      setSelectedVersion('');
      setTargets([]);
      onApplied();
    } catch (reason) {
      const code = (reason as Error).message;
      setUncertain(code === 'OUTCOME_UNKNOWN');
      setMessage(code === 'OUTCOME_UNKNOWN'
        ? t('The result is unknown. Retry this same update.', 'Результат неизвестен. Повторите это же обновление.')
        : code === 'RULESET_MIGRATION_STALE' || code === 'RULESET_MIGRATION_BLOCKED' || code === 'RULESET_MIGRATION_UNAVAILABLE'
          ? t('The campaign changed. Request a fresh preview.', 'Кампания изменилась. Получите новый план обновления.')
          : t('Could not update the campaign rules.', 'Не удалось обновить правила кампании.'));
      if (code !== 'OUTCOME_UNKNOWN') setConfirmed(false);
    } finally { setBusy(false); }
  }

  return <section className="character-studio-sheet rules-migration-panel" aria-label={t('Campaign rules update', 'Обновление правил кампании')}>
    <header>
      <h3>{t('Update campaign rules', 'Обновить правила кампании')}</h3>
      <span>{t('D&D · same edition', 'D&D · та же редакция')}</span>
    </header>
    {targets.length > 1 && <label>{t('Target version', 'Целевая версия')}
      <select value={selectedVersion} onChange={event => {
        setSelectedVersion(event.currentTarget.value); void load(event.currentTarget.value);
      }} disabled={busy || uncertain}>
        {targets.map(target => <option key={target.digest} value={target.version}>{target.version}</option>)}
      </select>
    </label>}
    <button type="button" className="button secondary" onClick={() => void load()} disabled={busy || uncertain}>
      {plan ? t('Refresh preview', 'Обновить план') : t('Preview rules update', 'Посмотреть план обновления')}
    </button>
    {busy && <p role="status">{t('Checking the campaign…', 'Проверяем кампанию…')}</p>}
    {message && <p role="status">{message}</p>}
    {plan && <>
      <p>{t('Current and proposed releases', 'Текущий и новый выпуски')} · <strong>{plan.current.version} → {plan.target.version}</strong></p>
      {plan.stages && plan.stages.length > 1 && <p>{t('Migration path', 'Путь обновления')} ·
        {' '}{[plan.current, ...plan.stages].map(stage => stage.version).join(' → ')}</p>}
      <ul>{plan.changes.map(change => <li key={change}>{changes[change]}</li>)}</ul>
      <p>{t('Item instances kept with current equipment and quantities', 'Предметы с сохранением количества и экипировки')} · {plan.items}</p>
      <details>
        <summary>{t('Affected characters', 'Затронутые персонажи')} · {plan.characters.length}</summary>
        <ul>{plan.characters.map(sheet => <li key={sheet.id}>{sheet.name}
          {sheet.level && <> · {t('level', 'уровень')} {sheet.level}</>}
          {' · '}{t('active effects', 'активные эффекты')} {sheet.activeEffects}
          {sheet.archived && <> · {t('archived', 'в архиве')}</>}
        </li>)}</ul>
      </details>
      {plan.blockers.length > 0
        ? <ul role="alert">{plan.blockers.map(({ code, count }) => <li key={code}>{blockers[code]} · {count}</li>)}</ul>
        : <>
          <label className="character-studio-checkbox"><input type="checkbox" checked={confirmed} disabled={busy || uncertain}
            onChange={event => setConfirmed(event.currentTarget.checked)} />
            {' '}{t('Confirm the update for this campaign', 'Подтверждаю обновление для этой кампании')}
          </label>
          <button type="button" className="button primary" disabled={!confirmed || busy} onClick={() => void apply()}>
            {uncertain ? t('Retry the same update', 'Повторить обновление') : t('Apply rules update', 'Применить обновление правил')}
          </button>
        </>}
    </>}
  </section>;
}
