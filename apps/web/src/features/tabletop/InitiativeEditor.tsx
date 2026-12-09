import { useState } from 'react';
import type { PublicToken } from '@nri/contracts';
import type { InitiativeView } from './models';

export type InitiativeEdit = { operation: 'add'; entry: { tokenId: string | null; label: string; score: number; hidden: boolean } }
  | { operation: 'score'; id: string; score: number }
  | { operation: 'remove'; id: string };

export function InitiativeEditor({ view, tokens, disabled, ru, edit }: {
  view: InitiativeView; tokens: PublicToken[]; disabled: boolean; ru: boolean; edit: (command: InitiativeEdit) => Promise<void>;
}) {
  const [tokenId, setTokenId] = useState('');
  const available = tokens.filter(token => !view.entries.some(entry => entry.tokenId === token.id));
  const selected = available.find(item => item.id === tokenId);
  const text = (russian: string, english: string) => ru ? russian : english;
  return <details className="r2-initiative-edit">
    <summary>{text('Редактировать порядок', 'Edit initiative')}</summary>
    <ul>{view.entries.map(entry => <li key={entry.id}>
      <form onSubmit={event => {
        event.preventDefault();
        const score = Number(new FormData(event.currentTarget).get('score'));
        if (score !== entry.score) void edit({ operation: 'score', id: entry.id, score });
      }}>
        <label>{entry.label}<input key={entry.score} name="score" type="number" min={-9999} max={9999} defaultValue={entry.score} required disabled={disabled}/></label>
        <button type="submit" className="quiet-button" disabled={disabled}>{text('Сохранить', 'Save')}</button>
        <button type="button" className="quiet-button" aria-label={text('Удалить ', 'Remove ') + entry.label} disabled={disabled}
          onClick={() => void edit({ operation: 'remove', id: entry.id })}>×</button>
      </form>
    </li>)}</ul>
    {view.entries.length < 100 && <form onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const label = selected?.name.slice(0, 64) ?? String(data.get('label') ?? '').trim();
      if (label) void edit({ operation: 'add', entry: { tokenId: selected?.id ?? null,
        label, score: Number(data.get('score')), hidden: data.get('hidden') === 'on' } });
    }}>
      <label>{text('Участник', 'Participant')}
        <select value={selected?.id ?? ''} onChange={event => setTokenId(event.target.value)} disabled={disabled}>
          <option value="">{text('Без токена', 'Without a token')}</option>
          {available.map(token => <option value={token.id} key={token.id}>{token.name}</option>)}
        </select>
      </label>
      {!selected && <label>{text('Имя в инициативе', 'Initiative name')}<input name="label" maxLength={64} required disabled={disabled}/></label>}
      <label>{text('Значение инициативы', 'Initiative score')}<input name="score" type="number" min={-9999} max={9999} defaultValue={0} required disabled={disabled}/></label>
      <label className="check-setting"><input type="checkbox" name="hidden" disabled={disabled}/>{text('Скрыть от игроков', 'Hide from players')}</label>
      <button type="submit" className="button secondary" disabled={disabled}>{text('Добавить участника', 'Add participant')}</button>
    </form>}
  </details>;
}
