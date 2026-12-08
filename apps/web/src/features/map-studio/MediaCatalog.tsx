import { useEffect, useRef, useState } from 'react';
import { importedMapResourceSchema, mapMediaCatalogSchema, mapMediaCategory, mapMediaReference, type ImportedMapResource, type MapMediaItem } from '@nri/contracts/map-studio';
import { api } from '../../services/api';

export const mapMediaPath = '/api/map-studio/media';
export const mapMediaDragType = 'application/x-everdoor-map-media';
type Reference = NonNullable<ImportedMapResource['media']>;
type Translate = (english: string, russian: string) => string;

const categories = {
  FOREST: ['Forest & nature', 'Лес и природа'],
  ROADS_WATER: ['Roads & water', 'Дороги и водоёмы'],
  VILLAGE: ['Village', 'Деревня'],
  INTERIORS: ['Tavern & interiors', 'Таверна и интерьеры'],
  DUNGEON: ['Stone dungeon', 'Каменное подземелье'],
  OTHER: ['Other', 'Прочее'],
} as const;

export const mediaName = (row: Pick<MapMediaItem, 'name' | 'nameRu'>, ru: boolean) => ru && row.nameRu ? row.nameRu : row.name;

function versionPath({ assetId, version }: Reference) {
  return `${mapMediaPath}/${assetId}/versions/${version}`;
}

export async function fetchMediaResource(reference: Reference, signal?: AbortSignal) {
  const value = await api(versionPath(reference), { ...(signal && { signal }) });
  return importedMapResourceSchema.parse((value as { resource?: unknown }).resource);
}

export function readMediaDrag(value: string) {
  try {
    const pin = mapMediaReference.safeParse(JSON.parse(value));
    return pin.success ? pin.data : undefined;
  } catch { return undefined; }
}

export function recordMediaUse({ assetId }: Reference) {
  return api(`${mapMediaPath}/${assetId}/activity`, { method: 'PUT', body: JSON.stringify({ used: true }) });
}

export function MediaCatalog({ ru, changed, canReplace, select, replace, newVersion, onError }: {
  ru: boolean; changed: number; canReplace: boolean; select: (resource: ImportedMapResource) => void;
  replace: (resource: ImportedMapResource) => void; newVersion: (item: MapMediaItem) => void;
  onError: (message: string) => void;
}) {
  const tr: Translate = (en, russian) => ru ? russian : en;
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [kind, setKind] = useState('');
  const [filter, setFilter] = useState('');
  const currentFilter = useRef(filter);
  useEffect(() => { currentFilter.current = filter; }, [filter]);
  const [offset, setOffset] = useState(0);
  const [catalog, setCatalog] = useState<ReturnType<typeof mapMediaCatalogSchema.parse>>();
  const [preview, setPreview] = useState<MapMediaItem>();
  const [version, setVersion] = useState<number>();
  const [versions, setVersions] = useState<number[]>([]);
  const [projection, setProjection] = useState<'top' | 'dimetric'>('top');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    const params = new URLSearchParams({ offset: String(offset) });
    if (query.trim()) params.set('q', query.trim());
    if (category) params.set('category', category);
    if (filter) params.set('filter', filter);
    if (kind) params.set('kind', kind);
    setLoading(true); setFailed(false);
    const timer = window.setTimeout(() => {
      void api(mapMediaPath + '?' + params, { signal: abort.signal }).then(value => {
        if (!abort.signal.aborted) setCatalog(mapMediaCatalogSchema.parse(value));
      }).catch(() => { if (!abort.signal.aborted) setFailed(true); })
        .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    }, query ? 160 : 0);
    return () => { abort.abort(); window.clearTimeout(timer); };
  }, [category, changed, filter, kind, offset, query, retry]);

  useEffect(() => {
    if (!preview) return;
    const abort = new AbortController();
    setVersions([preview.version]);
    void api<{ versions: { version: number }[] }>(mapMediaPath + '/' + preview.assetId + '/versions', { signal: abort.signal })
      .then(result => { if (!abort.signal.aborted) setVersions(result.versions.map(row => row.version)); })
      .catch(() => undefined);
    return () => abort.abort();
  }, [preview]);

  async function useResource(ref: Reference, replaceSelection = false) {
    setBusy(true);
    try {
      const resource = await fetchMediaResource(ref);
      if (replaceSelection) replace(resource);
      else select(resource);
      void recordMediaUse(ref).then(() => { if (currentFilter.current === 'recent') setRetry(value => value + 1); }).catch(() => undefined);
    } catch { onError(tr('Could not load this artwork. Try again.', 'Не удалось загрузить изображение. Повторите попытку.')); }
    finally { setBusy(false); }
  }

  async function favorite(item: MapMediaItem) {
    setBusy(true);
    try {
      await api(mapMediaPath + '/' + item.assetId + '/activity', { method: 'PUT', body: JSON.stringify({ favorite: !item.favorite }) });
      setRetry(value => value + 1);
    } catch { onError(tr('Could not save your favorite.', 'Не удалось сохранить избранное.')); }
    finally { setBusy(false); }
  }

  const setFilterValue = (set: (value: string) => void, value: string) => { set(value); setOffset(0); };
  const pageItems = catalog?.items ?? [];
  const previewPin = preview && { assetId: preview.assetId, version: version ?? preview.version };
  return <section className="map-media-catalog" aria-label={tr('Media library', 'Медиатека')}>
    <h2>{tr('Media library', 'Медиатека')}</h2>
    <input type="search" aria-label={tr('Find media', 'Найти ресурс')} placeholder={tr('Search by name or tag', 'Название или метка')}
      maxLength={80} value={query} onChange={event => setFilterValue(setQuery, event.target.value)} />
    <select aria-label={tr('Media category', 'Категория медиа')} value={category} onChange={event => setFilterValue(setCategory, event.target.value)}>
      <option value="">{tr('All sets', 'Все наборы')}</option>
      {mapMediaCategory.options.map(key => <option value={key} key={key}>{tr(categories[key][0], categories[key][1])}</option>)}
    </select>
    <div className="map-media-filters">
      <select aria-label={tr('Media kind', 'Вид медиа')} value={kind} onChange={event => setFilterValue(setKind, event.target.value)}>
        <option value="">{tr('All types', 'Все виды')}</option><option value="PROP">{tr('Objects', 'Объекты')}</option>
        <option value="MATERIAL">{tr('Surfaces', 'Покрытия')}</option>
      </select>
      <select aria-label={tr('Media collection', 'Подборка медиа')} value={filter} onChange={event => setFilterValue(setFilter, event.target.value)}>
        <option value="">{tr('Library', 'Библиотека')}</option><option value="favorite">{tr('Favorites', 'Избранное')}</option>
        <option value="recent">{tr('Recent', 'Недавние')}</option><option value="owned">{tr('My imports', 'Мой импорт')}</option>
      </select>
    </div>
    {preview && previewPin && <div className="map-media-preview" role="region" aria-label={tr('Artwork preview', 'Предпросмотр ресурса')}>
      <header><strong>{mediaName(preview, ru)}</strong><button type="button" onClick={() => setPreview(undefined)}>{tr('Close preview', 'Закрыть')}</button></header>
      <img src={versionPath(previewPin) + '/image/' + projection} alt={mediaName(preview, ru)} />
      <div className="map-actions">
        <button type="button" aria-pressed={projection === 'top'} onClick={() => setProjection('top')}>2D</button>
        <button type="button" aria-pressed={projection === 'dimetric'} onClick={() => setProjection('dimetric')}>2.5D</button>
      </div>
      <label>{tr('Version', 'Версия')}<select value={previewPin.version} onChange={event => setVersion(Number(event.target.value))}>
        {versions.map(value => <option key={value} value={value}>{value}</option>)}
      </select></label>
      <p>{preview.width} × {preview.depth} · {tr('canvas units', 'ед. карты')}</p>
      <div className="map-actions">
        <button type="button" disabled={busy} onClick={() => void useResource(previewPin)}>{tr('Use artwork', 'Применить')}</button>
        <button type="button" disabled={busy || !canReplace} onClick={() => void useResource(previewPin, true)}>{tr('Replace selected artwork', 'Заменить у выделенного')}</button>
        {preview.editable && <button type="button" onClick={() => newVersion(preview)}>{tr('Upload new version', 'Загрузить новую версию')}</button>}
      </div>
    </div>}
    {loading && <p role="status">{tr('Loading media…', 'Загрузка медиатеки…')}</p>}
    {failed && <button type="button" onClick={() => setRetry(value => value + 1)}>{tr('Retry media library', 'Повторить загрузку медиатеки')}</button>}
    {!loading && !failed && pageItems.length === 0 && <p>{tr('No artwork matches your filters.', 'Нет ресурсов по заданным фильтрам.')}</p>}
    {!loading && !failed && <div className="map-media-grid">{pageItems.map(item => {
      const name = mediaName(item, ru);
      const ref = { assetId: item.assetId, version: item.version };
      return <article key={item.assetId}>
        <button className="map-media-tile" type="button" disabled={busy} aria-label={tr('Use ', 'Выбрать ') + name}
          draggable onDragStart={event => event.dataTransfer.setData(mapMediaDragType, JSON.stringify(ref))}
          onClick={() => void useResource(ref)}>
          <img alt="" loading="lazy" src={versionPath(ref) + '/image/thumbnail'}/><span>{name}</span>
        </button>
        <div className="map-media-tile-tools">
          <button type="button" aria-label={tr('Preview ', 'Просмотреть ') + name} onClick={() => { setPreview(item); setVersion(item.version); setProjection('top'); }}>⌕</button>
          <button type="button" aria-label={tr('Favorite ', 'В избранное ') + name} aria-pressed={item.favorite}
            disabled={busy} onClick={() => void favorite(item)}>{item.favorite ? '★' : '☆'}</button>
        </div>
      </article>;
    })}</div>}
    <div className="map-actions">
      {offset > 0 && <button onClick={() => setOffset(value => value - 48)}>{tr('Previous', 'Назад')}</button>}
      {catalog?.nextOffset != null && <button onClick={() => setOffset(catalog.nextOffset!)}>{tr('More media', 'Дальше')}</button>}
    </div>
  </section>;
}
