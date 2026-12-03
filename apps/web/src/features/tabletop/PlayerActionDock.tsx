import { useTranslation } from 'react-i18next';
import { InstrumentIcon } from '../experience/InstrumentIcon';

export type RailTarget = 'chat' | 'initiative' | 'roll';

export function PlayerActionDock({ onSheet, onInspect }: { onSheet: () => void; onInspect: (target: RailTarget) => void }) {
  const { i18n } = useTranslation();
  const ru = i18n.language.startsWith('ru');
  const items = [
    { icon: 'sheet', name: ru ? 'Открыть лист персонажа' : 'Open character sheet', run: onSheet },
    { icon: 'chat', name: ru ? 'Перейти к чату' : 'Go to chat', run: () => onInspect('chat') },
    { icon: 'dice', name: ru ? 'Открыть броски' : 'Show dice rolls', run: () => onInspect('roll') },
    { icon: 'flag', name: ru ? 'Показать порядок хода' : 'Show turn order', run: () => onInspect('initiative') },
  ] as const;
  return <nav className="player-action-dock" aria-label={ru ? 'Действия игрока' : 'Player actions'}>
    {items.map(({ name, icon, run }) => <button type="button" key={icon} title={name} aria-label={name} onClick={run}><InstrumentIcon name={icon} /></button>)}
  </nav>;
}
