import { useState } from 'react';
import { type MapBarrier, type MapDocument } from '@nri/contracts/map-studio';
import { mergedWall, replaceOpening, splitWall } from './wallSegmentEditing';

type Props = {
  doc: MapDocument; walls: MapBarrier[]; save: (doc: MapDocument) => boolean;
  select: (ids: Set<string>) => void; tr: (en: string, ru: string) => string;
};

export function BarrierCommands({ doc, walls, save, select, tr }: Props) {
  const [percent, setPercent] = useState('50');
  const [converting, setConverting] = useState(false);
  const a = walls[0]!;
  const target = a.obstacle.kind === 'DOOR' ? 'WINDOW' : 'DOOR';
  const [movement, setMovement] = useState(a.obstacle.blocksMovement);
  const [sight, setSight] = useState(target === 'DOOR');
  const [secret, setSecret] = useState(a.obstacle.visibility === 'SECRET');
  const [state, setState] = useState<'OPEN' | 'CLOSED' | 'LOCKED'>('CLOSED');
  if (walls.length === 2) {
    const b = walls[1]!, combined = mergedWall(doc, a, b);
    if (!walls.every(e => e.obstacle.kind === 'WALL')) return null;
    return <div><button disabled={!combined} onClick={() => {
      if (!combined) return;
      const next = { ...doc, elements: doc.elements.filter(e => e !== b).map(e => e === a ? combined : e) };
      if (save(next)) select(new Set([a.id]));
    }}>{tr('Join wall segments', 'Соединить сегменты стены')}</button>
      {!combined && <small>{tr('Choose two collinear ends with the same material, ownership and collision rules and no third branch.', 'Выберите два соосных сегмента с общей точкой, одинаковой отделкой, связями и коллизиями без ответвлений.')}</small>}</div>;
  }
  if (walls.length !== 1) return null;
  if (a.obstacle.kind === 'WALL') {
    const length = Math.hypot(a.obstacle.start.x - a.obstacle.end.x, a.obstacle.start.y - a.obstacle.end.y);
    const valid = Number(percent) / 100 * length >= 1 && (1 - Number(percent) / 100) * length >= 1;
    return <div><label>{tr('Split position (%)', 'Место разделения (%)')}<input type="number" step="any" min={0} max={100}
      value={percent} onChange={event => setPercent(event.target.value)} /></label>
      <button disabled={!valid} onClick={() => {
        const result = splitWall(doc, a, Number(percent));
        if (result && save(result.document)) select(result.ids);
      }}>{tr('Split wall', 'Разделить стену')}</button></div>;
  }
  const action = target === 'WINDOW' ? tr('Replace with window', 'Заменить окном') : tr('Replace with door', 'Заменить дверью');
  return <div><button aria-expanded={converting} onClick={() => setConverting(!converting)}>{action}</button>
    {converting && <fieldset className="map-opening-change"><legend>{tr('New opening properties', 'Свойства нового проёма')}</legend>
      <label className="map-check"><input type="checkbox" checked={movement} onChange={e => setMovement(e.target.checked)} />{tr('Block passage', 'Перекрыть проход')}</label>
      <label className="map-check"><input type="checkbox" checked={sight} onChange={e => setSight(e.target.checked)} />{tr('Obstruct sight', 'Перекрыть обзор')}</label>
      <label className="map-check"><input type="checkbox" checked={secret} onChange={e => setSecret(e.target.checked)} />{tr('Secret opening', 'Секретный проём')}</label>
      {target === 'DOOR' && <label>{tr('Initial door state', 'Исходное состояние двери')}<select value={state}
        onChange={e => setState(e.target.value as typeof state)}>
        <option value="CLOSED">{tr('Closed', 'Закрыта')}</option><option value="OPEN">{tr('Open', 'Открыта')}</option><option value="LOCKED">{tr('Locked', 'Заперта')}</option>
      </select></label>}
      <button onClick={() => {
        save(replaceOpening(doc, a, target, { blocksMovement: movement, blocksVision: sight, visibility: secret ? 'SECRET' : 'STANDARD', doorState: state }));
        setConverting(false);
      }}>{tr('Apply opening change', 'Применить замену')}</button>
    </fieldset>}
  </div>;
}
