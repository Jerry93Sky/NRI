import { useEffect, useState } from 'react';
import type { PublicToken } from '@nri/contracts';
import { characterPersistenceResponses } from '@nri/contracts/character-persistence';
import { api } from '../../services/api';
import type { Member, Scene } from './models';
import type { SceneDisplay, useSceneDelivery } from './useSceneDelivery';

type Cards = ReturnType<typeof characterPersistenceResponses.characters.parse>;

export function PlayerDisplays({ campaignId, ru, members, displays, label, tokens, scene, assigned, onSelect, onSheet, onSight }: {
  campaignId: string; ru: boolean; members: Member[]; displays: ReturnType<typeof useSceneDelivery>;
  label: (state: SceneDisplay) => string; tokens: PublicToken[]; scene: Scene | null; assigned: Scene | null;
  onSelect: (token: PublicToken) => void; onSheet: (id: string) => void; onSight: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [cards, setCards] = useState<Cards | null>();
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void api('/api/campaigns/' + campaignId + '/characters?limit=100', { signal: controller.signal })
      .then(value => {
        if (!controller.signal.aborted) setCards(characterPersistenceResponses.characters.parse(value));
      }).catch(() => { if (!controller.signal.aborted) setCards(null); });
    return () => controller.abort();
  }, [campaignId, open]);

  const players = members.filter(member => member.role === 'PLAYER');
  const online = new Set(displays.map(d => d.userId));
  return <details onToggle={event => {
    setOpen(event.currentTarget.open);
    if (!event.currentTarget.open) setCards(undefined);
  }}>
    <summary>{ru ? 'Доставка' : 'Player displays'} · {online.size}/{players.length}</summary>
    {open && <div className="first-delivery-popover">
      {!displays.length && <span>{ru ? 'Ждём подтверждения от игроков' : 'Waiting for players to confirm'}</span>}
      <ul className="first-roster">{players.map(member => {
        const owned = tokens.filter(token => token.ownerUserId === member.userId);
        const sheets = cards?.items.filter(card => card.ownerUserId === member.userId && !card.archivedAt);
        return <li key={member.userId}>
          {displays.filter(d => d.userId === member.userId).map((d, index) => <div key={index}>
            <strong>{member.displayName} · {label(d.state)}</strong>
            <small>{ru ? 'На связи' : 'Connected'} · {d.sceneTitle ?? (d.sceneId === assigned?.id ? assigned?.title : '—')}</small>
          </div>)}
          {!online.has(member.userId) && <strong>{member.displayName} · {ru ? 'Нет отчёта' : 'No report'}</strong>}
          {sheets?.length ? sheets.map(card => <button key={card.id} className="quiet-button" onClick={event => {
            event.currentTarget.closest('details')?.removeAttribute('open');
            onSheet(card.id);
          }}>{ru ? 'Лист' : 'Sheet'} · {card.name}</button>) : <small>{cards === undefined
            ? (ru ? 'Загрузка листов…' : 'Loading sheets…') : !cards || cards.nextCursor
              ? (ru ? 'Проверьте список персонажей' : 'Check character list')
              : (ru ? 'Лист не назначен' : 'No assigned sheet')}</small>}
          {owned.length ? owned.map(token => <button className="quiet-button" key={token.id} onClick={event => {
            event.currentTarget.closest('details')?.removeAttribute('open');
            onSelect(token);
          }}>{ru ? 'Выбрать' : 'Select'} · {token.name}</button>) : <small>{ru ? 'Нет токена на открытой сцене' : 'No token on this scene'}</small>}
        </li>;
      })}</ul>
      {displays.some(d => d.state === 'no-sight' && d.sceneId === scene?.id) &&
        <button className="quiet-button" onClick={onSight}>{ru ? 'Назначить источник зрения' : 'Assign a sight source'}</button>}
    </div>}
  </details>;
}
