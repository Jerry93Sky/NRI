import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { mapDocumentSchema, mapLimits, materialIds, newMap, propIds, type MapDocument, type MapElement, type MapLayer, type MapMaterial, type MapProject, type MapProjectRow, type MapProp } from '@nri/contracts/map-studio';
import { mapPropArt, mapPropThumbnail, materialArt, renderMapSvg } from '@nri/contracts/map-art';
import { api } from '../../services/api';
import type { Campaign } from '../tabletop/models';
import { applyMapTool, hitElement, moveElements, placeProp, preferredLayer, starterMap, starterMaps, tools, uid, type MapTool } from './editorModel';
import { MapViewport, mapImageUrl } from './MapViewport';
import { mapLibraryPath, useMapDraft } from './useMapDraft';
import './mapStudio.css';

type Props = { ownerId: string; language: 'ru' | 'en'; id: string | null; campaigns: Campaign[];
  onClose: () => void; onOpen: (id: string | null) => void; onScene: (campaignId: string, sceneId: string) => void };
const toolNames: Record<MapTool, [string, string, string]> = {
  select: ['↖', 'Select', 'Выбор'], pan: ['✥', 'Pan', 'Панорама'], brush: ['✎', 'Brush', 'Кисть'], erase: ['◇', 'Erase', 'Ластик'],
  fill: ['▧', 'Fill', 'Заливка'], sample: ['⌖', 'Sample', 'Пипетка'], road: ['⌁', 'Road', 'Дорога'], water: ['≈', 'Water', 'Вода'],
  wall: ['▰', 'Wall', 'Стена'], room: ['□', 'Room', 'Комната'], door: ['▯', 'Door', 'Дверь'], window: ['⊞', 'Window', 'Окно'],
  object: ['♧', 'Object', 'Объект'], scatter: ['⁙', 'Scatter', 'Рассеивание'], light: ['☼', 'Light', 'Свет'],
};
const layerNames: Record<MapLayer['id'], [string, string]> = {
  BACKGROUND: ['Background', 'Фон'], TERRAIN: ['Terrain', 'Ландшафт'], WATER: ['Water', 'Вода'], ROADS: ['Roads', 'Дороги'],
  FLOORS: ['Floors', 'Полы'], NATURE: ['Nature', 'Природа'], STRUCTURES: ['Structures', 'Постройки'], WALLS: ['Walls', 'Стены'],
  OPENINGS: ['Doors and windows', 'Двери и окна'], DECORATIONS: ['Decorations', 'Декор'], FURNITURE: ['Furniture', 'Мебель'],
  ROOFS: ['Roofs', 'Крыши'], LIGHTING: ['Lighting', 'Свет'], GM_GEOMETRY: ['GM geometry', 'Геометрия ведущего'], HIDDEN: ['Hidden objects', 'Скрытые объекты'],
};
const names: Record<MapProp | MapMaterial, [string, string]> = {
  grass: ['Grass', 'Трава'], dryGrass: ['Dry grass', 'Сухая трава'], earth: ['Earth', 'Земля'], mud: ['Mud', 'Грязь'],
  sand: ['Sand', 'Песок'], stone: ['Stone', 'Камень'], gravel: ['Gravel', 'Гравий'], snow: ['Snow', 'Снег'], marsh: ['Marsh', 'Болото'],
  litter: ['Leaf litter', 'Листва'], shallows: ['Shallows', 'Мелководье'], deepWater: ['Deep water', 'Глубокая вода'],
  wood: ['Wood', 'Дерево'], tile: ['Tile', 'Плитка'], oak: ['Oak', 'Дуб'], pine: ['Pine', 'Сосна'], shrub: ['Shrub', 'Куст'],
  boulder: ['Boulder', 'Валун'], stump: ['Stump', 'Пень'], log: ['Fallen log', 'Бревно'], flowers: ['Flowers', 'Цветы'], mushrooms: ['Mushrooms', 'Грибы'],
  bridge: ['Bridge', 'Мост'], fence: ['Fence', 'Забор'], column: ['Column', 'Колонна'], steps: ['Steps', 'Ступени'], roof: ['Roof', 'Крыша'],
  table: ['Table', 'Стол'], chair: ['Chair', 'Стул'], bed: ['Bed', 'Кровать'], chest: ['Chest', 'Сундук'], barrel: ['Barrel', 'Бочка'],
  crate: ['Crate', 'Ящик'], tent: ['Tent', 'Палатка'], campfire: ['Campfire', 'Костёр'], well: ['Well', 'Колодец'], cart: ['Cart', 'Повозка'], lantern: ['Lantern', 'Фонарь'],
};

function download(filename: string, data: Blob) {
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url; link.download = filename; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function exportImage(doc: MapDocument, grid: boolean, roofs: boolean, lighting: boolean) {
  const image = new Image();
  image.src = mapImageUrl(renderMapSvg(doc, { projection: doc.projection, studio: true, roofs, lighting, grid, standalone: true }));
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('CANVAS_UNAVAILABLE');
  context.drawImage(image, 0, 0);
  const png = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!png) throw new Error('IMAGE_EXPORT_FAILED');
  download(doc.title + '.png', png);
}

export function MapStudio(props: Props) {
  const { id, onOpen, onClose, language } = props;
  const ru = language === 'ru';
  const tr = (en: string, russian: string) => ru ? russian : en;
  const [rows, setRows] = useState<MapProjectRow[]>([]);
  const [project, setProject] = useState<MapProject | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [archived, setArchived] = useState(false);
  const [sort, setSort] = useState('recent');
  const [create, setCreate] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const samples = useMemo(() => starterMaps.map((_sample, index) => {
    const doc = starterMap(index, ru);
    return { doc, url: mapImageUrl(renderMapSvg(doc, { projection: index === 3 ? 'DIMETRIC' : 'TOP_DOWN', studio: true, roofs: index !== 2, lighting: true, standalone: true })) };
  }), [ru]);

  useEffect(() => {
    let active = true;
    setError(''); setLoading(true);
    const work = id
      ? api<{ project: MapProject }>(mapLibraryPath + '/' + id).then(result => { if (active) setProject(result.project); })
      : api<{ projects: MapProjectRow[] }>(mapLibraryPath).then(result => { if (active) { setRows(result.projects); setProject(null); } });
    void work.catch(cause => { if (active) setError(String(cause.message)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id]);

  async function createProject(doc: MapDocument) {
    setBusy(true); setError('');
    try {
      const { project: next } = await api<{ project: MapProject }>(mapLibraryPath, { method: 'POST', body: JSON.stringify(doc) });
      setCreate(false); onOpen(next.id);
    } catch (cause) { setError((cause as Error).message); } finally { setBusy(false); }
  }

  async function rowAction(row: MapProjectRow, action: 'archive' | 'copy') {
    setBusy(true); setError('');
    try {
      const init = action === 'copy' ? { method: 'POST' } : { method: 'PUT', body: JSON.stringify({ revision: row.revision, archived: !row.archivedAt }) };
      const { project: result } = await api<{ project: MapProject }>(mapLibraryPath + '/' + row.id + '/' + action, init);
      if (action === 'copy') onOpen(result.id);
      else setRows(current => current.map(item => item.id === row.id ? result : item));
    } catch (cause) { setError((cause as Error).message); } finally { setBusy(false); }
  }

  async function importProject(source: File) {
    setError('');
    try {
      if (source.size > mapLimits.documentBytes) throw new Error(tr('The map file is too large.', 'Файл карты слишком большой.'));
      const parsed = mapDocumentSchema.safeParse(JSON.parse(await source.text()));
      if (!parsed.success) throw new Error(tr('Unsupported or invalid map document.', 'Формат карты не поддерживается или документ повреждён.'));
      await createProject(parsed.data);
    } catch (cause) { setError((cause as Error).message); }
  }

  if (id && project?.id === id && !project.archivedAt && !loading) {
    return <MapEditor key={project.id} {...props} project={project} onBack={() => onOpen(null)} onCopy={createProject} />;
  }
  const matches = rows.filter(row => Boolean(row.archivedAt) === archived && row.title.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  if (sort === 'title') matches.sort((a, b) => a.title.localeCompare(b.title, language));
  return <section className="map-library">
    <header className="map-library-heading"><div><button className="back-link" onClick={id ? () => onOpen(null) : onClose}>← {id ? tr('Map library', 'Библиотека карт') : tr('Campaigns', 'Кампании')}</button>
      <h1>{tr('Map Studio', 'Мастерская карт')}</h1></div>
      {!id && <div className="map-actions"><button className="button secondary" onClick={() => file.current?.click()} disabled={busy}>{tr('Import map', 'Импорт карты')}</button>
        <button className="button primary" onClick={() => setCreate(!create)} disabled={busy}>{tr('New map', 'Новая карта')}</button>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={event => {
          const item = event.target.files?.[0]; event.target.value = ''; if (item) void importProject(item);
        }} /></div>}
    </header>
    {error && <p className="map-message" role="alert">{error}</p>}
    {loading && <p role="status">{tr('Loading maps…', 'Загрузка карт…')}</p>}
    {id && !loading && project?.archivedAt && <p>{tr('Restore this map from the archive to edit it.', 'Восстановите карту из архива, чтобы редактировать её.')}</p>}
    {!id && <>
      {create && <form className="map-create" onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const title = String(fields.get('title')).trim();
        if (title) void createProject(newMap(title, Number(fields.get('width')), Number(fields.get('height'))));
      }}>
        <label>{tr('Map name', 'Название карты')}<input name="title" autoFocus required maxLength={80} /></label>
        <label>{tr('Width', 'Ширина')}<input name="width" type="number" min={256} max={4096} defaultValue={1024} required /></label>
        <label>{tr('Height', 'Высота')}<input name="height" type="number" min={256} max={4096} defaultValue={768} required /></label>
        <button className="button primary" disabled={busy}>{tr('Create map', 'Создать карту')}</button>
      </form>}
      <section aria-label={tr('My maps', 'Мои карты')}><div className="map-list-heading"><h2>{tr('My maps', 'Мои карты')}</h2>
        <input type="search" aria-label={tr('Find a map', 'Найти карту')} placeholder={tr('Find a map', 'Найти карту')} value={search} onChange={event => setSearch(event.target.value)} />
        <select aria-label={tr('Sort maps', 'Сортировка карт')} value={sort} onChange={event => setSort(event.target.value)}><option value="recent">{tr('Recently edited', 'Недавно изменённые')}</option><option value="title">{tr('Name', 'Название')}</option></select>
        <label className="map-check"><input type="checkbox" checked={archived} onChange={event => setArchived(event.target.checked)} />{tr('Archive', 'Архив')}</label>
      </div>
      {!matches.length && !loading && <p className="map-empty">{tr('Create a blank map or start with an editable example.', 'Создайте пустую карту или возьмите редактируемый пример.')}</p>}
      <ul className="map-project-list">{matches.map(row => <li key={row.id}><div>
        <button className="map-project-name" disabled={Boolean(row.archivedAt)} onClick={() => onOpen(row.id)}>{row.title}</button>
        <small>{tr('Revision', 'Ревизия')} {row.revision} · {new Date(row.updatedAt).toLocaleDateString(language)}</small></div>
        <button className="quiet-button" disabled={busy} onClick={() => void rowAction(row, 'copy')}>{tr('Duplicate', 'Дублировать')}</button>
        <button className="quiet-button" disabled={busy} onClick={() => void rowAction(row, 'archive')}>{row.archivedAt ? tr('Restore', 'Восстановить') : tr('Archive', 'Архивировать')}</button></li>)}</ul>
      </section>
      <section><h2>{tr('Editable examples', 'Редактируемые примеры')}</h2><div className="map-sample-grid">{samples.map(({ doc, url }) =>
        <button key={doc.title} disabled={busy} aria-label={tr('Use example', 'Открыть пример') + ': ' + doc.title} onClick={() => void createProject(doc)}>
          <img src={url} alt="" /><span>{doc.title}</span>
        </button>)}</div></section>
    </>}
  </section>;
}

type EditorProps = Props & { project: MapProject; onBack: () => void; onCopy: (doc: MapDocument) => Promise<void> };
function MapEditor({ project, ownerId, language, campaigns, onBack, onClose, onCopy, onScene }: EditorProps) {
  const ru = language === 'ru';
  const tr = (en: string, russian: string) => ru ? russian : en;
  const draft = useMapDraft(ownerId, project);
  const { document: doc, commit } = draft;
  const [tool, setTool] = useState<MapTool>('brush');
  const [layer, setLayer] = useState<MapLayer['id']>('TERRAIN');
  const [material, setMaterial] = useState<MapMaterial>('grass');
  const [asset, setAsset] = useState<MapProp>('oak');
  const [width, setWidth] = useState(96);
  const [opacity, setOpacity] = useState(1);
  const [soft, setSoft] = useState(true);
  const [square, setSquare] = useState(false);
  const [smooth, setSmooth] = useState(true);
  const [density, setDensity] = useState(16);
  const [lightTint, setLightTint] = useState('#ffc080');
  const [lightIntensity, setLightIntensity] = useState(.85);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [grid, setGrid] = useState(true);
  const [roofs, setRoofs] = useState(true);
  const [lights, setLights] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [panel, setPanel] = useState<'publish' | 'history' | null>(null);
  const [target, setTarget] = useState(campaigns.find(entry => entry.role !== 'PLAYER')?.campaign.id ?? '');
  const [publication, setPublication] = useState<{ campaignId: string; sceneId: string } | null>(null);
  const [revisionList, setRevisionList] = useState<{ revision: number; createdAt: string }[]>([]);
  const [error, setError] = useState('');
  const [publishing, setPublishing] = useState(false);
  const receipt = useRef<{ key: string; requestId: string } | null>(null);
  const clipboard = useRef<MapElement[]>([]);
  const fit = useRef<(() => void) | null>(null);
  const locked = useMemo(() => new Set<string>(doc.layers.filter(item => item.locked).map(item => item.id)), [doc.layers]);
  const item = doc.elements.find(value => selected.has(value.id) && !locked.has(value.layer));
  const readable = (key: MapProp | MapMaterial) => names[key][ru ? 1 : 0];
  const defaultPropLayer = (value: MapProp): MapLayer['id'] => {
    if (value === 'roof') return 'ROOFS';
    const groups = { nature: 'NATURE', construction: 'STRUCTURES', interior: 'FURNITURE', camp: 'DECORATIONS', light: 'DECORATIONS' } as const;
    return groups[mapPropArt[value].category];
  };
  const chooseTool = (next: MapTool) => {
    setError(''); setTool(next);
    const suggested = next === 'object' || next === 'scatter' ? defaultPropLayer(asset) : preferredLayer[next];
    if (suggested) setLayer(suggested);
    if (next === 'road') setMaterial('earth');
    if (next === 'water') setMaterial('shallows');
    if (next === 'room') setMaterial('wood');
  };
  const draw = (points: { x: number; y: number }[]) => {
    const next = applyMapTool(doc, points, { tool, layer, material, asset, width, opacity, soft, square, smooth, density, lightTint, lightIntensity });
    if (next === doc && (tool === 'door' || tool === 'window')) setError(tr('Choose a wall with enough space on both sides of the opening.', 'Укажите стену, на которой достаточно места по обе стороны проёма.'));
    else { setError(''); commit(next); }
  };
  const remove = () => {
    commit(current => ({ ...current, elements: current.elements.filter(item => !selected.has(item.id) || locked.has(item.layer)) }));
    setSelected(new Set());
  };
  const copy = () => { clipboard.current = doc.elements.filter(item => selected.has(item.id) && !locked.has(item.layer)); };
  const paste = () => {
    const copies = clipboard.current.filter(item => !locked.has(item.layer)).map(item => ({ ...item, id: uid() }));
    if (!copies.length || doc.elements.length + copies.length > mapLimits.elements) return;
    const ids = new Set(copies.map(item => item.id));
    const displaced = moveElements({ ...doc, elements: [...doc.elements, ...copies] }, ids, doc.grid.size / 2, doc.grid.size / 2);
    const validated = mapDocumentSchema.safeParse(displaced);
    if (!validated.success) { setError(tr('The copied elements would overlap an existing barrier.', 'Копия наложится на существующее препятствие.')); return; }
    commit(displaced); setSelected(ids);
  };
  const changeItem = (next: MapElement) => commit(current => ({ ...current,
    elements: current.elements.map(item => item.id === next.id && !locked.has(item.layer) ? next : item) }));
  const updateLayer = (next: MapLayer) => commit(current => ({ ...current, layers: current.layers.map(item => item.id === next.id ? next : item) }));
  const reorderLayer = (delta: number) => {
    const layers = [...doc.layers], index = layers.findIndex(item => item.id === layer);
    if (!layers[index + delta]) return;
    [layers[index], layers[index + delta]] = [layers[index + delta]!, layers[index]!];
    commit({ ...doc, layers });
  };

  useEffect(() => {
    if (panel !== 'history') return;
    let relevant = true;
    void api<{ revisions: typeof revisionList }>(mapLibraryPath + '/' + project.id + '/revisions').then(({ revisions }) => {
      if (relevant) setRevisionList(revisions);
    }, cause => { if (relevant) setError(cause.message); });
    return () => { relevant = false; };
  }, [panel, project.id, draft.revision]);

  async function publish() {
    if (publishing || !target) return;
    setPublishing(true); setError(''); setPublication(null);
    try {
      const revision = await draft.save();
      if (!revision) return;
      const key = [target, revision, doc.projection].join('/');
      const requestId = receipt.current?.key === key ? receipt.current.requestId : uid();
      receipt.current = { key, requestId };
      const result = await api<{ sceneId: string }>(mapLibraryPath + '/' + project.id + '/publish', {
        method: 'POST', body: JSON.stringify({ revision, campaignId: target, projection: doc.projection, requestId }),
      });
      receipt.current = null;
      setPublication({ campaignId: target, sceneId: result.sceneId });
    } catch (cause) { setError((cause as Error).message); } finally { setPublishing(false); }
  }

  const proceed = (action: () => void) => {
    if (draft.changed && !window.confirm(tr('Leave the editor? Unsaved edits are kept in this tab.', 'Выйти из редактора? Несохранённые правки сохранятся в этой вкладке.'))) return;
    action();
  };
  const json = () => download(doc.title + '.everdoor.json', new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }));
  const active = doc.layers.find(item => item.id === layer)!;
  const stateText = {
    saved: tr('Saved', 'Сохранено'), saving: tr('Saving…', 'Сохранение…'), unsaved: tr('Unsaved changes', 'Есть несохранённые правки'),
    error: tr('Save failed. Retry or export your draft.', 'Сохранение не удалось. Повторите или экспортируйте черновик.'),
    conflict: tr('A newer revision exists. Save your changes as a copy or export them.', 'Есть более свежая ревизия. Сохраните изменения как копию или экспортируйте их.'),
  }[draft.state];
  return <section className="map-editor" onKeyDown={event => {
    if ((event.target as Element).closest('input, textarea, select, button') || event.repeat) return;
    const cmd = event.ctrlKey || event.metaKey, pressed = event.key.toLowerCase();
    if (cmd && pressed === 'z') { event.preventDefault(); if (event.shiftKey) draft.redo(); else draft.undo(); }
    if (cmd && pressed === 'y') { event.preventDefault(); draft.redo(); }
    if (cmd && pressed === 's') { event.preventDefault(); void draft.save(); }
    if (cmd && pressed === 'c' && selected.size) { event.preventDefault(); copy(); }
    if (cmd && pressed === 'v' && clipboard.current.length) { event.preventDefault(); paste(); }
    if (event.key === 'Delete') remove();
    if (event.key === 'Escape') { setSelected(new Set()); setPanel(null); }
  }}>
    <header className="map-editor-heading">
      <button className="back-link" onClick={() => proceed(onBack)}>← {tr('Map library', 'Библиотека карт')}</button>
      <h1>{doc.title}</h1>
      <div className="map-actions">
        <button aria-pressed={doc.projection === 'TOP_DOWN'} disabled={doc.projectionLock === 'DIMETRIC'} onClick={() => commit({ ...doc, projection: 'TOP_DOWN' })}>2D</button>
        <button aria-pressed={doc.projection === 'DIMETRIC'} disabled={doc.projectionLock === 'TOP_DOWN'} onClick={() => commit({ ...doc, projection: 'DIMETRIC' })}>2.5D</button>
        <button disabled={!draft.canUndo} onClick={draft.undo}>{tr('Undo', 'Отменить')}</button>
        <button disabled={!draft.canRedo} onClick={draft.redo}>{tr('Redo', 'Повторить')}</button>
        <button disabled={!draft.changed || draft.state === 'saving' || draft.state === 'conflict'} onClick={() => void draft.save()}>{tr('Save', 'Сохранить')}</button>
        <button onClick={() => setPanel(panel === 'history' ? null : 'history')}>{tr('History', 'История')}</button>
        <button className="button primary" onClick={() => setPanel(panel === 'publish' ? null : 'publish')}>{tr('Publish scene', 'Опубликовать сцену')}</button>
      </div>
    </header>
    <div className="map-tools" aria-label={tr('Map tools', 'Инструменты карты')}>
      {tools.map(value => <button key={value} title={toolNames[value][ru ? 2 : 1]} aria-label={toolNames[value][ru ? 2 : 1]} aria-pressed={value === tool} onClick={() => chooseTool(value)}>
        <span aria-hidden="true">{toolNames[value][0]}</span><small>{toolNames[value][ru ? 2 : 1]}</small>
      </button>)}
      <div className="map-tool-spacer" />
      <button aria-pressed={leftOpen} onClick={() => setLeftOpen(!leftOpen)}>{tr('Assets', 'Ресурсы')}</button>
      <button aria-pressed={rightOpen} onClick={() => setRightOpen(!rightOpen)}>{tr('Inspector', 'Свойства')}</button>
      <button onClick={() => fit.current?.()}>{tr('Fit map', 'Вписать')}</button>
    </div>
    <div className="map-workspace">
      {leftOpen && <aside className="map-assets">
        <h2>{tr('Materials', 'Материалы')}</h2>
        <div className="map-materials">{materialIds.map(value => <button key={value} title={readable(value)} aria-label={readable(value)} aria-pressed={material === value}
          style={{ backgroundColor: materialArt[value][0] }} onClick={() => setMaterial(value)} />)}</div>
        <h2>{tr('Object library', 'Библиотека объектов')}</h2>
        <input type="search" aria-label={tr('Find objects', 'Найти объекты')} placeholder={tr('Find objects', 'Найти объекты')} value={search} onChange={event => setSearch(event.target.value)} />
        <select aria-label={tr('Object category', 'Категория объектов')} value={category} onChange={event => setCategory(event.target.value)}>
          <option value="">{tr('All categories', 'Все категории')}</option>
          <option value="nature">{tr('Nature', 'Природа')}</option><option value="construction">{tr('Construction', 'Строительство')}</option>
          <option value="interior">{tr('Interior', 'Интерьер')}</option><option value="camp">{tr('Camp', 'Лагерь')}</option><option value="light">{tr('Lighting', 'Свет')}</option>
        </select>
        <div className="map-props">{propIds.filter(id => (!category || mapPropArt[id].category === category) && readable(id).toLocaleLowerCase().includes(search.toLocaleLowerCase())).map(value =>
          <button key={value} aria-pressed={asset === value && (tool === 'object' || tool === 'scatter')} draggable
            onDragStart={event => event.dataTransfer.setData('application/x-everdoor-map-prop', value)}
            onClick={() => { setAsset(value); setTool(tool === 'scatter' ? 'scatter' : 'object'); setLayer(defaultPropLayer(value)); }}>
            <img src={mapImageUrl(mapPropThumbnail(value, doc.projection))} alt="" /><span>{readable(value)}</span>
          </button>)}</div>
      </aside>}
      <MapViewport key={doc.projection + doc.width + '/' + doc.height} doc={doc} tool={tool} selected={selected} grid={grid} roofs={roofs} lights={lights} locked={locked} fitRef={fit} ru={ru}
        select={setSelected} draw={draw} move={(ids, { x, y }) => commit(current => moveElements(current, new Set([...ids].filter(id => !locked.has(current.elements.find(item => item.id === id)?.layer ?? ''))), x, y))}
        drop={(id, point) => {
          const prop = propIds.find(value => value === id);
          if (!prop || doc.elements.length >= mapLimits.elements || locked.has(defaultPropLayer(prop))) return;
          commit({ ...doc, elements: [...doc.elements, placeProp(prop, point, defaultPropLayer(prop))] });
        }}
        sample={point => {
          const hit = [...doc.elements].reverse().find(item => 'material' in item && hitElement(item, point, 0));
          setMaterial(hit && 'material' in hit ? hit.material : doc.ground); setTool('brush'); setLayer('TERRAIN');
        }} />
      {rightOpen && <aside className="map-inspector">
        <details open><summary>{tr('Tool settings', 'Настройки инструмента')}</summary>
          <label>{tr('Size / radius', 'Размер / радиус')}<input type="range" min={16} max={512} value={width} onChange={event => setWidth(Number(event.target.value))} /><output>{width}</output></label>
          {tool === 'brush' && <><label>{tr('Intensity', 'Интенсивность')}<input type="range" min=".05" max="1" step=".05" value={opacity} onChange={event => setOpacity(Number(event.target.value))} /></label>
            <label className="map-check"><input type="checkbox" checked={square} onChange={event => setSquare(event.target.checked)} />{tr('Square brush', 'Квадратная кисть')}</label>
            <label className="map-check"><input type="checkbox" checked={soft} onChange={event => setSoft(event.target.checked)} />{tr('Soft edge', 'Мягкий край')}</label></>}
          {(tool === 'road' || tool === 'water') && <label className="map-check"><input type="checkbox" checked={smooth} onChange={event => setSmooth(event.target.checked)} />{tr('Smooth path', 'Плавная линия')}</label>}
          {tool === 'scatter' && <label>{tr('Density', 'Плотность')}<input type="range" min={1} max={40} value={density} onChange={event => setDensity(Number(event.target.value))} /></label>}
          {tool === 'light' && <><label>{tr('Color', 'Цвет')}<input type="color" value={lightTint} onChange={event => setLightTint(event.target.value)} /></label>
            <label>{tr('Intensity', 'Интенсивность')}<input type="range" min=".1" max="1" step=".05" value={lightIntensity} onChange={event => setLightIntensity(Number(event.target.value))} /></label></>}
        </details>
        {selected.size > 0 && <details open><summary>{tr('Selection', 'Выделение')} · {selected.size}</summary>
          <div className="map-actions"><button onClick={() => { copy(); paste(); }}>{tr('Duplicate', 'Дублировать')}</button><button onClick={remove}>{tr('Delete', 'Удалить')}</button></div>
          {item && <label>{tr('Layer', 'Слой')}<select value={item.layer} onChange={event => changeItem({ ...item, layer: event.target.value as MapLayer['id'] })}>
            {doc.layers.filter(value => !value.locked).map(value => <option key={value.id} value={value.id}>{layerNames[value.id][ru ? 1 : 0]}</option>)}
          </select></label>}
          {item?.kind === 'PROP' && (['width', 'depth', 'rotation', 'elevation', 'order'] as const).map((field, index) =>
            <label key={field}>{(ru ? ['Ширина', 'Глубина', 'Поворот', 'Высота', 'Порядок'] : ['Width', 'Depth', 'Rotation', 'Height', 'Depth order'])[index]}
              <input key={item.id + field + item[field]} type="number" defaultValue={item[field]} onBlur={event => { if (event.target.value) changeItem({ ...item, [field]: Number(event.target.value) }); }} /></label>)}
          {item?.kind === 'BARRIER' && <>
            <label className="map-check"><input type="checkbox" checked={item.obstacle.blocksMovement} onChange={event => changeItem({ ...item, obstacle: { ...item.obstacle, blocksMovement: event.target.checked } })} />{tr('Blocks movement', 'Блокирует движение')}</label>
            <label className="map-check"><input type="checkbox" checked={item.obstacle.blocksVision} onChange={event => changeItem({ ...item, obstacle: { ...item.obstacle, blocksVision: event.target.checked } })} />{tr('Blocks sight', 'Блокирует обзор')}</label>
            <label className="map-check"><input type="checkbox" checked={item.obstacle.visibility === 'SECRET'} onChange={event => changeItem({ ...item, obstacle: { ...item.obstacle, visibility: event.target.checked ? 'SECRET' : 'STANDARD' } })} />{tr('Secret', 'Секретное препятствие')}</label>
            {item.obstacle.kind === 'DOOR' && <label>{tr('Door state', 'Состояние двери')}<select value={item.obstacle.doorState ?? 'CLOSED'} onChange={event => changeItem({ ...item, obstacle: { ...item.obstacle, doorState: event.target.value as 'OPEN' | 'CLOSED' | 'LOCKED' } })}>
              <option value="OPEN">{tr('Open', 'Открыта')}</option><option value="CLOSED">{tr('Closed', 'Закрыта')}</option><option value="LOCKED">{tr('Locked', 'Заперта')}</option></select></label>}
          </>}
        </details>}
        <details open><summary>{tr('Layers', 'Слои')}</summary>
          <select aria-label={tr('Active layer', 'Активный слой')} value={layer} onChange={event => setLayer(event.target.value as MapLayer['id'])}>
            {doc.layers.map(value => <option key={value.id} value={value.id}>{layerNames[value.id][ru ? 1 : 0]}</option>)}
          </select><div className="map-actions">
            <button aria-label={tr('Raise layer', 'Поднять слой')} onClick={() => reorderLayer(1)}>↑</button><button aria-label={tr('Lower layer', 'Опустить слой')} onClick={() => reorderLayer(-1)}>↓</button>
          </div>
          <label className="map-check"><input type="checkbox" checked={active.visible} onChange={event => updateLayer({ ...active, visible: event.target.checked })} />{tr('Visible', 'Показывать')}</label>
          <label className="map-check"><input type="checkbox" checked={active.locked} onChange={event => updateLayer({ ...active, locked: event.target.checked })} />{tr('Locked layer', 'Заблокирован')}</label>
          <label className="map-check"><input type="checkbox" checked={active.private} disabled={active.id === 'GM_GEOMETRY' || active.id === 'HIDDEN'} onChange={event => updateLayer({ ...active, private: event.target.checked })} />{tr('GM only', 'Только ведущему')}</label>
          <label>{tr('Opacity', 'Прозрачность')}<input type="range" min="0" max="1" step=".05" value={active.opacity} onChange={event => updateLayer({ ...active, opacity: Number(event.target.value) })} /></label>
        </details>
        <details><summary>{tr('Map settings', 'Настройки карты')}</summary>
          <label>{tr('Name', 'Название')}<input key={doc.title} maxLength={80} defaultValue={doc.title} onBlur={event => { if (event.target.value.trim()) commit({ ...doc, title: event.target.value.trim() }); }} /></label>
          <label>{tr('Description', 'Описание')}<textarea key={doc.description} maxLength={500} defaultValue={doc.description} onBlur={event => commit({ ...doc, description: event.target.value })} /></label>
          <label>{tr('Grid size', 'Размер сетки')}<input key={doc.grid.size} type="number" min={8} max={256} defaultValue={doc.grid.size} onBlur={event => commit({ ...doc, grid: { ...doc.grid, size: Number(event.target.value) } })} /></label>
          <label>{tr('Distance per cell', 'Расстояние на клетку')}<input key={doc.grid.units} type="number" min=".01" max="1000" step=".01" defaultValue={doc.grid.units} onBlur={event => commit({ ...doc, grid: { ...doc.grid, units: Number(event.target.value) } })} /></label>
          <label>{tr('Distance unit', 'Единица расстояния')}<input key={doc.grid.label} maxLength={24} defaultValue={doc.grid.label} onBlur={event => { if (event.target.value.trim()) commit({ ...doc, grid: { ...doc.grid, label: event.target.value.trim() } }); }} /></label>
          <label className="map-check"><input type="checkbox" checked={doc.projectionLock !== null} onChange={event => commit({ ...doc, projectionLock: event.target.checked ? doc.projection : null })} />{tr('Lock projection', 'Зафиксировать проекцию')}</label>
          <label className="map-check"><input type="checkbox" checked={doc.grid.snap} onChange={event => commit({ ...doc, grid: { ...doc.grid, snap: event.target.checked } })} />{tr('Snap to grid', 'Привязка к сетке')}</label>
          <label className="map-check"><input type="checkbox" checked={grid} onChange={event => setGrid(event.target.checked)} />{tr('Show grid', 'Показывать сетку')}</label>
          <label className="map-check"><input type="checkbox" checked={roofs} onChange={event => setRoofs(event.target.checked)} />{tr('Show roofs in studio', 'Показывать крыши в редакторе')}</label>
          <label className="map-check"><input type="checkbox" checked={doc.collision} onChange={event => commit({ ...doc, collision: event.target.checked })} />{tr('Scene collisions', 'Коллизии сцены')}</label>
          <label className="map-check"><input type="checkbox" checked={doc.fog} onChange={event => commit({ ...doc, fog: event.target.checked })} />{tr('Private scene fog', 'Приватный туман сцены')}</label>
        </details>
        <details><summary>{tr('Lighting', 'Освещение')}</summary>
          <label className="map-check"><input type="checkbox" checked={lights} onChange={event => setLights(event.target.checked)} />{tr('Preview lights', 'Предпросмотр света')}</label>
          <select aria-label={tr('Ambient light', 'Общий свет')} value={doc.lighting.ambient} onChange={event => commit({ ...doc, lighting: { ...doc.lighting, ambient: event.target.value === 'NIGHT' ? 'NIGHT' : 'DAY' } })}>
            <option value="DAY">{tr('Day', 'День')}</option><option value="NIGHT">{tr('Night', 'Ночь')}</option></select>
          {doc.lighting.lights.map((light, index) => <div className="map-light" key={light.id}>
            <span>{tr('Light', 'Свет')} {index + 1} · {Math.round(light.position.x)}, {Math.round(light.position.y)}</span>
            <input aria-label={tr('Light radius', 'Радиус света') + ' ' + (index + 1)} type="number" min={16} max={2048} key={light.radius} defaultValue={light.radius} onBlur={event => commit({ ...doc, lighting: { ...doc.lighting, lights: doc.lighting.lights.map(value => value.id === light.id ? { ...value, radius: Number(event.target.value) } : value) } })} />
            <button aria-label={tr('Remove light', 'Убрать свет') + ' ' + (index + 1)} onClick={() => commit({ ...doc, lighting: { ...doc.lighting, lights: doc.lighting.lights.filter(value => value.id !== light.id) } })}>×</button>
          </div>)}
        </details>
      </aside>}
    </div>
    <footer className="map-editor-footer">
      <span role="status">{stateText} · {tr('Revision', 'Ревизия')} {draft.revision}</span>
      <span>{doc.elements.length} / {mapLimits.elements} · {doc.grid.units} {doc.grid.label}</span>
      <div className="map-actions">
        {draft.state === 'conflict' && <button onClick={() => void onCopy({ ...doc, title: doc.title.slice(0, 73) + ' (copy)' })}>{tr('Save as copy', 'Сохранить как копию')}</button>}
        <button onClick={json}>{tr('Export project', 'Экспорт проекта')}</button>
        <button onClick={() => void exportImage(doc, grid, roofs, lights).catch(cause => setError(cause.message))}>{tr('Export GM PNG', 'Экспорт PNG ведущего')}</button>
      </div>
    </footer>
    {error && <p className="map-message" role="alert">{error}</p>}
    {panel && <div className="map-dialog" role="dialog" aria-modal="false" aria-label={panel === 'publish' ? tr('Publish map', 'Публикация карты') : tr('Revision history', 'История ревизий')}>
      <button className="map-dialog-close" aria-label={tr('Close panel', 'Закрыть панель')} onClick={() => setPanel(null)}>×</button>
      {panel === 'history' ? <><h2>{tr('Revision history', 'История ревизий')}</h2>
        {revisionList.map(row => <button key={row.revision} onClick={() => void api<{ document: MapDocument }>(mapLibraryPath + '/' + project.id + '/revisions/' + row.revision)
          .then(result => { commit(result.document); setSelected(new Set()); setPanel(null); }, cause => setError(cause.message))}>
          {tr('Restore revision', 'Восстановить ревизию')} {row.revision} · {new Date(row.createdAt).toLocaleString(language)}
        </button>)}</> : <><h2>{tr('Publish an independent scene', 'Опубликовать независимую сцену')}</h2>
        <p>{tr('The selected campaign receives a new GM draft in the current projection. Activate it from the table when ready.', 'В выбранной кампании появится новый черновик ведущего в текущей проекции. Активируйте его с игрового стола.')}</p>
        <label>{tr('Campaign', 'Кампания')}<select value={target} onChange={event => setTarget(event.target.value)}>
          <option value="">{tr('Choose a campaign', 'Выберите кампанию')}</option>
          {campaigns.filter(entry => entry.role !== 'PLAYER').map(entry => <option key={entry.campaign.id} value={entry.campaign.id}>{entry.campaign.title}</option>)}
        </select></label>
        <div className="map-actions"><button className="button primary" disabled={!target || publishing || Boolean(publication) || draft.state === 'saving' || draft.state === 'conflict'} onClick={() => void publish()}>
          {publishing ? tr('Publishing…', 'Публикация…') : tr('Create scene', 'Создать сцену')}
        </button>
          {!target && <button onClick={() => proceed(onClose)}>{tr('Go to campaigns', 'Перейти к кампаниям')}</button>}
          {publication && <button onClick={() => proceed(() => onScene(publication.campaignId, publication.sceneId))}>{tr('Open GM scene', 'Открыть сцену ведущего')}</button>}
        </div></>}
    </div>}
  </section>;
}
