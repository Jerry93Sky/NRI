import type { PublicToken } from '@nri/contracts';
import { InstrumentIcon } from '../experience/InstrumentIcon';

export function PlayerHeroCard({ hero, ru, collapsed, disabled, onToggle, onRoll, onSheet, onInventory }: {
  hero: PublicToken | undefined; ru: boolean; collapsed: boolean; disabled: boolean;
  onToggle: () => void; onRoll: () => void; onSheet: () => void; onInventory: () => void;
}) {
  return <section className="r2-hero-card" aria-label={ru ? 'Герой на игровом столе' : 'Tabletop hero'}>
    <header>
      {hero?.imageAssetId
        ? <img src={`/api/assets/${hero.imageAssetId}?variant=thumbnail`} alt="" />
        : <InstrumentIcon name="token" />}
      <strong>{hero?.name ?? (ru ? 'Персонажи' : 'Characters')}</strong>
      <button type="button" className="quiet-button" onClick={onToggle} aria-expanded={!collapsed}
        aria-label={collapsed ? (ru ? 'Развернуть героя' : 'Expand hero') : (ru ? 'Свернуть героя' : 'Collapse hero')}>
        {collapsed ? '+' : '−'}
      </button>
    </header>
    {!collapsed && <>
      {hero?.resources.some(Boolean) && <div className="r2-hero-resources">
        {hero.resources.map((resource, index) => resource && <span key={index} title={resource.label}>
          <strong>{resource.label}</strong> {resource.current} / {resource.maximum}
        </span>)}
      </div>}
      <div className="r2-hero-actions">
        <button type="button" className="quiet-button" onClick={onSheet}>{ru ? 'Лист' : 'Sheet'}</button>
        <button type="button" className="quiet-button" onClick={onInventory}>{ru ? 'Снаряжение' : 'Gear'}</button>
        <button type="button" className="quiet-button" onClick={onRoll} disabled={disabled}
          aria-label={ru ? 'Быстрый бросок d20' : 'Quick d20 roll'}><InstrumentIcon name="dice" /> d20</button>
      </div>
    </>}
  </section>;
}
