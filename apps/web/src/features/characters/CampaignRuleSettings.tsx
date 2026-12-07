import { useEffect, useState } from 'react';
import { characterPersistenceResponses } from '@nri/contracts/character-persistence';
import type { CharacterPackagePin } from '@nri/contracts/characters';
import { api } from '../../services/api';
import { RulesMigrationPanel } from './RulesMigrationPanel';

export function CampaignRuleSettings({ campaignId, ru }: { campaignId: string; ru: boolean }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  const [pin, setPin] = useState<CharacterPackagePin | null>(null);
  const path = '/api/campaigns/' + campaignId;
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoading(true); setError(false);
    void api(path + '/rules-lock', { signal: controller.signal }).then(value => {
      if (!controller.signal.aborted) setPin(characterPersistenceResponses.rulesLock.parse(value).rulesLock?.pin ?? null);
    }).catch(() => {
      if (!controller.signal.aborted) setError(true);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [open, path, reload]);
  return <details className="lobby-door-setting" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{ru ? 'Настройки правил кампании' : 'Campaign rules settings'}</summary>
    {loading && <p role="status">{ru ? 'Загружаем версию правил…' : 'Loading the current rules version…'}</p>}
    {error && <button className="button secondary" type="button" onClick={() => setReload(value => value + 1)}>
      {ru ? 'Повторить загрузку правил' : 'Retry loading campaign rules'}</button>}
    {open && !loading && !error && !pin && <p>{ru ? 'Версия правил ещё не закреплена.' : 'The campaign has no pinned rules.'}</p>}
    {open && pin && <>
      <p>{ru ? 'Закреплённая версия' : 'Pinned version'} · <strong>{pin.version}</strong></p>
      <RulesMigrationPanel endpoint={path + '/rules-migration'} ru={ru} onApplied={() => setReload(value => value + 1)} />
    </>}
  </details>;
}
