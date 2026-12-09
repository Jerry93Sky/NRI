import { rectangularRoof, roofProfiles, unlinkedFloors, type BuildingFloor, type BuildingRoof, type MapBuilding, type StairConnection } from '@nri/contracts/map-studio';
import { uid } from './editorModel';

type Props = {
  buildings: MapBuilding[]; building?: MapBuilding | undefined; floor?: BuildingFloor | undefined;
  tr: (en: string, ru: string) => string; select: (buildingId: string, floorId?: string) => void;
  create: () => void; addFloor: (copy: boolean) => void; removeFloor: () => void; reshape: () => void;
  change: (building: MapBuilding) => void; beginStair: (destination: string) => void;
  open: boolean; cutaway: boolean; setCutaway: (value: boolean) => void;
};
const roofNames: Record<BuildingRoof['profile'], [string, string]> = {
  FLAT: ['Flat', 'Плоская'], SHED: ['Shed', 'Односкатная'], GABLE: ['Gable', 'Двускатная'], HIP: ['Hip', 'Вальмовая'],
};
export function BuildingControls({ buildings, building, floor, tr, select, create, addFloor, removeFloor, reshape, change, beginStair, open, cutaway, setCutaway }: Props) {
  const updateFloor = (patch: Partial<BuildingFloor>) => building && floor &&
    change({ ...building, floors: building.floors.map(item => item.id === floor.id ? { ...item, ...patch } : item) });
  const updateRoof = (patch: Partial<BuildingRoof>) => building?.roof && change({ ...building, roof: { ...building.roof, ...patch } });
  const updateStair = (id: string, patch: Partial<StairConnection>) => building &&
    change({ ...building, stairs: building.stairs.map(item => item.id === id ? { ...item, ...patch } : item) });
  const roof = building?.roof;
  const index = building?.floors.findIndex(item => item.id === floor?.id) ?? -1;
  const next = building?.floors[index + 1];
  const rectangular = Boolean(building && rectangularRoof(building.floors.at(-1)!.contour));
  return <details className="map-building-panel" open={open}>
    <summary>{tr('Buildings and floors', 'Здания и этажи')}</summary>
    <div className="map-actions"><button onClick={create}>{tr('Draw building', 'Начертить здание')}</button></div>
    {!!buildings.length && <label>{tr('Building', 'Здание')}<select aria-label={tr('Building', 'Здание')} value={building?.id ?? ''} onChange={event => select(event.target.value)}>
      <option value="">{tr('Outside', 'Окрестности')}</option>
      {buildings.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select></label>}
    {building && floor && <>
      <label>{tr('Building name', 'Название здания')}<input key={building.name} maxLength={56} defaultValue={building.name} onBlur={event => {
        if (event.target.value.trim() && event.target.value.trim() !== building.name) change({ ...building, name: event.target.value.trim() });
      }} /></label>
      <label>{tr('Active floor', 'Активный этаж')}<select aria-label={tr('Active floor', 'Активный этаж')} value={floor.id} onChange={event => select(building.id, event.target.value)}>
        {building.floors.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <div className="map-actions">
        <button disabled={building.floors.length >= 6} onClick={() => addFloor(false)}>{tr('Add floor', 'Добавить этаж')}</button>
        <button disabled={building.floors.length >= 6} onClick={() => addFloor(true)}>{tr('Copy floor', 'Копировать этаж')}</button>
      </div>
      <label className="map-check"><input type="checkbox" checked={cutaway} onChange={event => setCutaway(event.target.checked)} />{tr('Interior cutaway', 'Показать интерьер')}</label>
      <details>
        <summary>{tr('Floor properties', 'Свойства этажа')}</summary>
        <label>{tr('Floor name', 'Название этажа')}<input key={floor.name} maxLength={56} defaultValue={floor.name} onBlur={event => {
          if (event.target.value.trim() && event.target.value.trim() !== floor.name) updateFloor({ name: event.target.value.trim() });
        }} /></label>
        <label>{tr('Floor height', 'Высота этажа')}<input key={floor.height} type="number" min={24} max={256} defaultValue={floor.height} onBlur={event => {
          if (event.target.validity.valid && event.target.valueAsNumber !== floor.height) updateFloor({ height: event.target.valueAsNumber });
        }} /></label>
        <label className="map-check"><input type="checkbox" checked={floor.ceiling} onChange={event => updateFloor({ ceiling: event.target.checked })} />{tr('Ceiling', 'Перекрытие')}</label>
        <div className="map-actions">
          <button onClick={reshape}>{tr('Redraw contour', 'Перечертить контур')}</button>
          {index > 0 && <button onClick={() => { if (window.confirm(tr('Remove this floor and its contents?', 'Удалить этаж и его содержимое?'))) removeFloor(); }}>{tr('Remove floor', 'Удалить этаж')}</button>}
        </div>
      </details>
      <details>
        <summary>{tr('Stairs', 'Лестницы')}</summary>
        {unlinkedFloors(building).length > 0 && <p className="map-hint">{tr('Connect every floor before publishing.', 'Перед публикацией соедините все этажи.')}</p>}
        {next && <button onClick={() => beginStair(next.id)}>{tr('Draw stairs to the next floor', 'Поставить лестницу на следующий этаж')}</button>}
        {building.stairs.filter(item => item.fromLevelId === floor.id || item.toLevelId === floor.id).map((item, i) => <fieldset key={item.id}>
          <legend>{tr('Stairs', 'Лестница')} {i + 1}</legend>
          <label>{tr('Direction', 'Направление')}<select value={item.direction} onChange={event => updateStair(item.id, { direction: event.target.value as StairConnection['direction'] })}>
            <option value="BOTH">{tr('Both ways', 'В обе стороны')}</option>
            <option value="UP">{tr('Up only', 'Только вверх')}</option>
            <option value="DOWN">{tr('Down only', 'Только вниз')}</option>
          </select></label>
          <label className="map-check"><input type="checkbox" checked={item.open} onChange={event => updateStair(item.id, { open: event.target.checked })} />{tr('Open', 'Открыта')}</label>
          <button onClick={() => change({ ...building, stairs: building.stairs.filter(value => value.id !== item.id) })}>{tr('Remove stairs', 'Убрать лестницу')}</button>
        </fieldset>)}
      </details>
      <details>
        <summary>{tr('Roof', 'Крыша')}</summary>
        {!roof ? <button onClick={() => { change({ ...building, roof: { id: uid(), profile: rectangular ? 'GABLE' : 'FLAT', rise: 50, overhang: 10, material: 'slate', visible: true } }); setCutaway(false); }}>
          {tr('Build roof', 'Построить крышу')}
        </button> : <>
          <label>{tr('Roof shape', 'Форма крыши')}<select aria-label={tr('Roof shape', 'Форма крыши')} value={roof.profile} onChange={event => updateRoof({ profile: event.target.value as BuildingRoof['profile'] })}>
            {roofProfiles.map(profile => <option key={profile} value={profile} disabled={profile !== 'FLAT' && !rectangular}>{tr(...roofNames[profile])}</option>)}
          </select></label>
          {!rectangular && <p className="map-hint">{tr('Sloped roofs require a rectangular contour.', 'Скаты поддерживаются для прямоугольного контура.')}</p>}
          <label>{tr('Roof material', 'Материал крыши')}<select value={roof.material} onChange={event => updateRoof({ material: event.target.value as BuildingRoof['material'] })}>
            <option value="slate">{tr('Slate', 'Сланец')}</option><option value="terracotta">{tr('Terracotta', 'Терракота')}</option><option value="shingle">{tr('Shingle', 'Дранка')}</option>
          </select></label>
          <label>{tr('Roof rise (slope)', 'Подъём крыши (уклон)')}<input type="range" min={8} max={224} step={2} value={roof.rise} onChange={event => updateRoof({ rise: Number(event.target.value) })} /></label>
          <label>{tr('Roof overhang', 'Свес крыши')}<input type="range" min={0} max={48} value={roof.overhang} onChange={event => updateRoof({ overhang: Number(event.target.value) })} /></label>
          <button onClick={() => { updateRoof({ visible: !roof.visible }); if (!roof.visible) setCutaway(false); }}>
            {roof.visible ? tr('Remove roof', 'Убрать крышу') : tr('Restore roof', 'Восстановить крышу')}
          </button>
        </>}
      </details>
    </>}
  </details>;
}
