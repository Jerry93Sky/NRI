import { useEffect, useState } from 'react';
import { normalizeScenePoint, type SceneLight, type SceneLighting, type ScenePoint, type SceneVision } from '@nri/contracts/geometry';

type Zone = NonNullable<SceneVision['zones']>[number];
type FogArea = NonNullable<SceneVision['fogAreas']>[number];
const effects = [
  ['REVEAL_EXPLORED', 'Reveal as explored', 'Открыть как исследованную'],
  ['HIDE', 'Hide with fog', 'Скрыть туманом'],
  ['MAGICAL_DARKNESS', 'Magical darkness', 'Магическая темнота'],
  ['DARKNESS', 'Darkness', 'Темнота'],
  ['LIGHT_OBSCUREMENT', 'Light obscurement', 'Лёгкая заслонённость'],
  ['HEAVY_OBSCUREMENT', 'Heavy obscurement', 'Сильная заслонённость'],
  ['DIM_LIGHT', 'Dim light', 'Тусклый свет'],
] as const;
type Effect = (typeof effects)[number][0];
type Area = { kind: 'fog'; item: FogArea } | { kind: 'zone'; item: Zone } | { kind: 'light'; item: SceneLight };
type Operation = { kind: 'draw'; effect: Effect; anchor?: ScenePoint } | { kind: 'move' | 'resize'; area: Area };
const isFog = (effect: Effect): effect is FogArea['effect'] => effect === 'HIDE' || effect === 'REVEAL_EXPLORED';
const clamp = (amount: number, min: number, max: number) => Math.min(max, Math.max(min, amount));

export function useVisionCanvasTools(scope: string, lighting: SceneLighting | undefined, width: number, height: number,
  update: (mutate: (value: SceneLighting) => SceneLighting) => void) {
  const [state, setState] = useState<{ scope: string; selectedId: string; operation: Operation | null }>();
  useEffect(() => { setState(previous => previous?.scope === scope ? previous : undefined); }, [scope]);
  const current = state?.scope === scope ? state : undefined;
  const operation = current?.operation ?? null;
  const areas: Area[] = [
    ...(lighting?.vision?.fogAreas ?? []).map(item => ({ kind: 'fog' as const, item })),
    ...(lighting?.vision?.zones ?? []).map(item => ({ kind: 'zone' as const, item })),
    ...(lighting?.lights ?? []).filter(item => item.brightRadius === 0 && !item.tokenId).map(item => ({ kind: 'light' as const, item })),
  ];
  const selected = areas.find(area => area.item.id === current?.selectedId);
  function set(operation: Operation | null, selectedId = current?.selectedId ?? '') {
    if (scope) setState({ scope, selectedId, operation });
  }
  function updateArea(area: Area, remove = false) {
    const replace = <T extends { id: string }>(items: readonly T[], item: T): T[] => remove ? items.filter(entry => entry.id !== item.id) :
      items.some(entry => entry.id === item.id) ? items.map(entry => entry.id === item.id ? item : entry) : [...items, item];
    update(value => {
      const vision = value.vision ?? { enabled: false };
      if (area.kind === 'light') return { ...value, lights: replace(value.lights, area.item) };
      if (area.kind === 'fog') return { ...value, vision: { ...vision, fogAreas: replace(vision.fogAreas ?? [], area.item) } };
      return { ...value, vision: { ...vision, zones: replace(vision.zones ?? [], area.item) } };
    });
    set(null, remove ? '' : area.item.id);
  }
  function position(x: number, y: number) {
    return normalizeScenePoint({ x, y });
  }
  function rectangle(from: ScenePoint, to: ScenePoint) {
    const w = clamp(Math.round(Math.abs(to.x - from.x)), 16, Math.min(4096, width));
    const h = clamp(Math.round(Math.abs(to.y - from.y)), 16, Math.min(4096, height));
    return { position: position(clamp(Math.min(from.x, to.x), 0, width - w), clamp(Math.min(from.y, to.y), 0, height - h)), width: w, height: h };
  }
  const radius = (from: ScenePoint, to: ScenePoint) => clamp(Math.round(Math.hypot(to.x - from.x, to.y - from.y)), 16, 2048);
  function click(point: ScenePoint) {
    if (!scope || !lighting || !operation) return;
    if (operation.kind === 'draw') {
      if (!operation.anchor) { set({ ...operation, anchor: point }); return; }
      const { effect, anchor } = operation;
      const id = crypto.randomUUID();
      if (isFog(effect)) updateArea({ kind: 'fog', item: { id, effect, ...rectangle(anchor, point) } });
      else if (effect === 'DIM_LIGHT') updateArea({ kind: 'light', item: {
        id, position: anchor, radius: radius(anchor, point), brightRadius: 0, tint: '#ffc47c', intensity: 1,
      } });
      else updateArea({ kind: 'zone', item: { id, effect, position: anchor, radius: radius(anchor, point) } });
      return;
    }
    const { area, kind } = operation;
    if (!areas.some(entry => entry.item.id === area.item.id)) { set(null); return; }
    if (area.kind === 'fog') {
      const { item } = area;
      updateArea({ kind: 'fog', item: kind === 'resize' ? { ...item, ...rectangle(item.position, point) } : {
        ...item, position: position(clamp(point.x - item.width / 2, 0, width - item.width), clamp(point.y - item.height / 2, 0, height - item.height)),
      } });
    } else if (area.kind === 'light') {
      updateArea({ kind: 'light', item: kind === 'resize' ? { ...area.item, radius: radius(area.item.position, point) } : { ...area.item, position: point } });
    } else {
      updateArea({ kind: 'zone', item: kind === 'resize' ? { ...area.item, radius: radius(area.item.position, point) } : { ...area.item, position: point } });
    }
  }
  return { areas, selected, operation, click, cancel: () => set(null), select: (id: string) => set(null, id),
    begin: (effect: Effect) => set({ kind: 'draw', effect }),
    edit: (kind: 'resize' | 'move') => { if (selected) set({ kind, area: selected }); },
    remove: () => { if (selected) updateArea(selected, true); } };
}

export function SceneVisionCanvasFields({ tools, locked, lights, tr }: {
  tools: ReturnType<typeof useVisionCanvasTools>; locked: boolean; lights: number; tr: (en: string, ru: string) => string;
}) {
  const [effect, setEffect] = useState<Effect>('HIDE');
  const maximum = isFog(effect) ? 32 : 16;
  const count = effect === 'DIM_LIGHT' ? lights : tools.areas.filter(area => area.kind === (isFog(effect) ? 'fog' : 'zone')).length;
  const active = tools.operation;
  const effectLabel = (id: Effect) => { const [,en,ru] = effects.find(([entry]) => entry === id)!; return tr(en, ru); };
  const firstPoint = isFog(effect) ? tr('Click the first corner.', 'Щёлкните по первому углу.') : tr('Click the centre.', 'Щёлкните по центру.');
  const secondPoint = isFog(effect) ? tr('Click the opposite corner.', 'Щёлкните по противоположному углу.') : tr('Click the boundary.', 'Щёлкните по границе.');
  return <fieldset className="scene-vision-canvas-fields" disabled={locked}>
    <legend>{tr('Draw light and fog on the map', 'Свет и туман на карте')}</legend>
    {active ? <>
      <p role="status">{active.kind === 'move' ? tr('Click the new centre.', 'Щёлкните по новому центру.') :
        active.kind === 'draw' && !active.anchor ? firstPoint : active.kind === 'resize' ? tr('Click the new boundary.', 'Щёлкните по новой границе.') : secondPoint}</p>
      <button type="button" className="quiet-button" onClick={tools.cancel}>{tr('Cancel map editing', 'Отменить действие на карте')}</button>
    </> : <>
      <label>{tr('Area type', 'Тип области')} <select value={effect} onChange={event => {
        const next = effects.find(([id]) => id === event.currentTarget.value);
        if (next) setEffect(next[0]);
      }}>{effects.map(([id, en, ru]) => <option key={id} value={id}>{tr(en, ru)}</option>)}</select></label>
      <button type="button" className="button secondary" disabled={count >= maximum} onClick={() => tools.begin(effect)}>{tr('Draw on map', 'Нарисовать на карте')}</button>
      {tools.areas.length > 0 && <label>{tr('Edit an area', 'Изменить область')} <select value={tools.selected?.item.id ?? ''}
        onChange={event => tools.select(event.currentTarget.value)}>
        <option value="">{tr('Choose an area', 'Выберите область')}</option>
        {tools.areas.map((area, index) => <option key={area.item.id} value={area.item.id}>
          {index + 1} · {effectLabel(area.kind === 'light' ? 'DIM_LIGHT' : area.item.effect)}</option>)}
      </select></label>}
      {tools.selected && <div className="lighting-actions">
        <button type="button" className="quiet-button" onClick={() => tools.edit('move')}>{tr('Move area on map', 'Переместить область')}</button>
        <button type="button" className="quiet-button" onClick={() => tools.edit('resize')}>{tr('Resize area on map', 'Изменить размер области')}</button>
        <button type="button" className="quiet-button" onClick={tools.remove}>{tr('Remove area', 'Удалить область')}</button>
      </div>}
    </>}
  </fieldset>;
}
