import { useState } from 'react';
import { type MapDocument } from '@nri/contracts/map-studio';
import { partitionedRoom, planRoomPartition, type RoomFloor } from './roomPartition';

type Props = { doc:MapDocument; floor:RoomFloor; save:(d:MapDocument)=>boolean; select:(s:Set<string>)=>void; tr:(en:string,ru:string)=>string };
export function RoomPartitionControls({doc, floor, save, select, tr}:Props) {
  const [axis,setAxis] = useState<'x'|'y'>('x');
  const paired = partitionedRoom(doc, floor);
  const plan = planRoomPartition(doc, floor, axis);
  const reasons = {
    geometry: tr('Use an axis-aligned rectangle with four whole perimeter walls and an uncovered floor.', 'Нужна комната прямоугольной формы по осям карты с четырьмя целыми стенами и без крыши.'),
    locked: tr('Unlock the participating room elements and layers.', 'Разблокируйте элементы комнаты и их слои.'),
    obstruction: tr('An independent wall touches this footprint.', 'Независимая стена касается контура или проходит внутри него.'),
    surfaces: tr('Match both floor materials, layers and instance settings before joining.', 'Перед объединением согласуйте материалы, слои и свойства полов.'),
    short: tr('Each room needs at least eight units and the map needs space for two more elements.', 'Для каждой комнаты нужно восемь единиц и два свободных места на карте.'),
  };
  return <details><summary>{tr('Room partition', 'Перегородка помещения')}</summary>
    {paired ? <small>{tr('Materials are independent. Moving or deleting a floor affects the connected pair.', 'Материал каждого пола меняется отдельно. Перемещение или удаление пола затрагивает обе связанные комнаты.')}</small> :
      <label>{tr('Partition direction', 'Направление перегородки')}<select value={axis} onChange={e => setAxis(e.target.value as typeof axis)}>
        <option value="x">{tr('North–south', 'Север — юг')}</option><option value="y">{tr('East–west', 'Запад — восток')}</option>
      </select></label>}
    <button disabled={plan.mode === 'blocked'} onClick={() => {
      if (plan.mode !== 'blocked' && save(plan.apply())) select(new Set([floor.roomId!]));
    }}>{paired ? tr('Join rooms', 'Объединить помещения') : tr('Split room in half', 'Разделить помещение пополам')}</button>
    {plan.mode === 'blocked' && <small>{reasons[plan.reason]}</small>}
  </details>;
}
