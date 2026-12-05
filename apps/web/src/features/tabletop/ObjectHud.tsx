import { useEffect, useRef, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { isGeometryArtwork, type PublicSceneObject } from '@nri/contracts';

export type ObjectCommand = 'inspect' | 'duplicate' | 'delete' | 'hide' | 'lock' | 'raise' | 'lower' | 'exchange';
export type ObjectPick = { ids: string[]; active: string; scope: string; x: number; y: number };

export function ObjectHud({ pick, objects, canEdit, layerLocked, choose, close, command }: {
  pick: ObjectPick;
  objects: PublicSceneObject[];
  canEdit: (object: PublicSceneObject) => boolean;
  layerLocked: (layerId: string) => boolean;
  choose: (id: string) => void;
  close: () => void;
  command: (id: string, action: ObjectCommand) => void;
}) {
  const { t, i18n } = useTranslation();
  const ru = i18n.language.startsWith('ru');
  const root = useRef<HTMLElement>(null);
  const object = objects.find(({ id }) => id === pick.active);
  useEffect(() => { root.current?.querySelector('button')?.focus(); }, [pick.scope]);
  function title(value: PublicSceneObject) {
    if (value.text && value.kind === 'TEXT') return value.text.slice(0, 60);
    if (value.mapAppearance) return ru ? 'Декорация' : 'Decoration';
    const key = value.kind.toLowerCase();
    return i18n.exists(key) ? t(key) : ru ? 'Область' : 'Area';
  }
  if (!object) return null;
  const bound = isGeometryArtwork(object);
  const edit = canEdit(object) && !bound;
  const rows: { id: ObjectCommand; label: string }[] = [
    { id: 'inspect', label: ru ? 'Свойства' : 'Properties' },
    ...(!bound && !layerLocked(object.layerId) ? [
      { id: 'duplicate' as const, label: t('duplicateObject') },
      { id: 'lock' as const, label: t(object.locked ? 'unlock' : 'lock') },
    ] : []),
    ...(edit ? [
      { id: 'hide' as const, label: t(object.visible ? 'hideObject' : 'showObject') },
      { id: 'raise' as const, label: t('raiseObject') },
      { id: 'lower' as const, label: t('lowerObject') },
      { id: 'delete' as const, label: ru ? 'Удалить объект' : 'Delete object' },
    ] : []),
    ...(!bound && !object.kind.startsWith('AREA_') ? [{ id: 'exchange' as const, label: ru ? 'Добыча и обмен' : 'Loot and trade' }] : []),
  ];
  return <section ref={root} className="token-hud object-hud" aria-label={ru ? 'Действия объекта' : 'Object actions'}
    style={{ left: pick.x, top: pick.y, '--hud-top': pick.y + 'px' } as CSSProperties}>
    <header><strong>{title(object)}</strong><button type="button" aria-label={ru ? 'Закрыть' : 'Close'} onClick={close}>×</button></header>
    {pick.ids.length > 1 && <label>{ru ? 'Объекты в этой точке' : 'Objects at this point'}
      <select value={object.id} onChange={(event) => choose(event.target.value)}>{pick.ids.map((id) => {
        const candidate = objects.find((value) => value.id === id);
        return candidate ? <option value={id} key={id}>{title(candidate)}</option> : null;
      })}</select>
    </label>}
    {bound && <p>{ru ? 'Стена связана с препятствием. Используйте инструменты геометрии.' : 'This wall is linked to an obstacle. Use the geometry tools.'}</p>}
    {rows.map(({ id, label }) => <button key={id} type="button" className={id === 'delete' ? 'object-hud-delete' : undefined}
      onClick={() => { command(object.id, id); close(); }}>{label}</button>)}
  </section>;
}
