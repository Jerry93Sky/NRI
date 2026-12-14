import type { BattleControls } from '../../characters/BattleBar';
import fate from './fate.svg';

export function Seals({controls, name, hp, ru}: {
  controls: BattleControls; name: string; hp: unknown; ru: boolean;
}) {
  const { maximum, defence, portrait } = controls;
  const max = typeof maximum === 'number' && maximum > 0 ? maximum : null;
  const health = typeof hp === 'number' ? (max ? hp+' / '+max : String(hp)) : '';
  const sheet = ru ? 'Лист героя' : 'Hero sheet';
  const roll = ru ? 'Бросить к20' : 'Roll d20';
  return <>
    <button className="ed-seal ed-hero" onClick={controls.sheet} title={sheet+' · '+name} aria-label={sheet}>
      {portrait ? <img src={'/api/assets/'+portrait+'?variant=thumbnail'} alt=""/> :
        <span className="ed-initial">{name.trim().slice(0,2)}</span>}
      {health && <span className="ed-hp">♥ {health}</span>}
      {max && typeof hp === 'number' && <svg className="ed-arc" viewBox="0 0 120 120" aria-hidden="true">
        <path d="M5 60a55 55 0 0 0 110 0" pathLength="100"/>
        <path d="M5 60a55 55 0 0 0 110 0" pathLength="100" strokeDasharray={Math.max(0,Math.min(100,hp/max*100))+' 100'}/>
      </svg>}
      {typeof defence === 'number' && <span className="ed-ac" title={ru?'Класс защиты':'Armor class'}>{defence}</span>}
      <b>{name}</b>
    </button>
    <button className="ed-seal ed-fate" onClick={controls.dice} title={roll} aria-label={roll} disabled={controls.rollPending}>
      <img src={fate} alt=""/><b>{roll}</b>
    </button>
  </>;
}
