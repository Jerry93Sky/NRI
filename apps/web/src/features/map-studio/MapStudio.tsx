import { PrefabShelf } from './PrefabShelf';
import { captureSelection, pasteSelection, type MapClipboard } from './mapClipboard';
import { BuildingControls } from './BuildingControls';
import { addBuilding, createFloor, floorView, mergeFloor, removeFloor, reshapeFloor, updateBuilding, type BuildingSelection } from './buildingEditing';
import { buildingKits, placeBuilding, type BuildingKit } from './buildingKits';
import { PublicationComparison } from './PublicationComparison';
import { ResourceLibrary } from './ResourceLibrary';
import { fetchMediaResource, readMediaDrag, recordMediaUse } from './MediaCatalog';
import { includeMedia, mediaLayer } from './editorMedia';
import { encodeMapProject, decodeMapProject } from './projectFile';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { buildingContains, buildingContainsGeometry, fitMapPoint, floorRootId, mapDocumentSchema, mapLimits, materialIds, newMap, pinMapDocument, propIds, type ImportedMapResource, type MapBuilding, type MapDocument, type MapPoint, type MapLayer, type MapMaterial, type MapProject, type MapProjectRow, type MapProp } from '@nri/contracts/map-studio';
import { mapPropArt, mapPropThumbnail, materialArt, renderMapSvg, type BuildingPreview } from '@nri/contracts/map-art';
import { api } from '../../services/api';
import type { Campaign } from '../tabletop/models';
import { applyMapTool, hitElement, placeProp, preferredLayer, starterMap, starterMaps, uid, type MapTool } from './editorModel';
import { removeMapSelection } from './openingEditing';
import { MapViewport, mapImageUrl } from './MapViewport';
import { mapLibraryPath, useMapDraft } from './useMapDraft';
import { ObjectInspector } from './ObjectInspector';
import './mapStudio.css';

type Props = { ownerId: string; language: 'ru' | 'en'; id: string | null; campaigns: Campaign[];
  onClose: () => void; onOpen: (id: string | null) => void; onScene: (campaignId: string, sceneId: string) => void };
const toolNames: Record<MapTool, [string, string, string]> = {
  building: ['⬠', 'Building contour', 'Контур здания'], stairs: ['▤', 'Stairs', 'Лестница'],
  prefab: ['▧', 'Place prefab', 'Разместить заготовку'], select: ['↖', 'Select', 'Выбор'], pan: ['✥', 'Pan', 'Панорама'], brush: ['✎', 'Brush', 'Кисть'], erase: ['◇', 'Erase', 'Ластик'],
  fill: ['▧', 'Fill', 'Заливка'], sample: ['⌖', 'Sample', 'Пипетка'], road: ['⌁', 'Road', 'Дорога'], water: ['≈', 'Water', 'Вода'],
  wall: ['▰', 'Wall', 'Стена'], room: ['□', 'Room', 'Комната'], polygonRoom: ['⬠', 'Polygon room', 'Многоугольная комната'], door: ['▯', 'Door', 'Дверь'], window: ['⊞', 'Window', 'Окно'],
  object: ['♧', 'Object', 'Объект'], scatter: ['⁙', 'Scatter', 'Рассеивание'], light: ['☼', 'Light', 'Свет'],
};
const toolGroups = [
  { title: ['View', 'Вид'], tools: ['select', 'pan'] },
  { title: ['Terrain', 'Рельеф'], tools: ['brush', 'erase', 'fill', 'sample'] },
  { title: ['Routes', 'Пути'], tools: ['road', 'water'] },
  { title: ['Build', 'Стройка'], tools: ['wall', 'room', 'polygonRoom', 'door', 'window'] },
  { title: ['Objects', 'Объекты'], tools: ['object', 'scatter'] },
  { title: ['Light', 'Свет'], tools: ['light'] },
] as const satisfies readonly { title: readonly [string, string]; tools: readonly MapTool[] }[];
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
  mossStump: ['Mossy oak stump', 'Мшистый дубовый пень'], crankWell: ['Stone crank well', 'Каменный колодец с воротом'],
  supplyCrate: ['Braced supply crate', 'Окованный ящик'], ochreTent: ['Ochre ridge tent', 'Охристая походная палатка'],
  berryBush: ['Wild berry bush', 'Лесной ягодник'], bronzeChest: ['Bronze-bound chest', 'Сундук с бронзовым замком'],
  deadSnag: ['Bleached tree snag', 'Сухая коряга'],
  fernClump: ['Woodland ferns', 'Лесной папоротник'],
  mossLog: ['Mossy fallen log', 'Замшелое бревно'],
  flyAgaric: ['Fly agaric cluster', 'Семейка мухоморов'],
  thornBramble: ['Thorn bramble', 'Колючая чаща'],
  rockCairn: ['Trail cairn', 'Каменный тур'],
  grainSacks: ['Grain sack', 'Мешок зерна'],
  rainBarrel: ['Rain barrel', 'Бочка для дождевой воды'],
  marketAwning: ['Market awning', 'Рыночный навес'],
  handcart: ['Farm handcart', 'Деревенская тележка'],
  washingLine: ['Washing line', 'Бельевая верёвка'],
  beeSkep: ['Straw beehive', 'Соломенный улей'],
  stoneSarcophagus: ['Carved sarcophagus', 'Резной саркофаг'],
  offeringAltar: ['Offering altar', 'Жертвенник'],
  brazier: ['Coal brazier', 'Жаровня с углями'],
  brokenPillar: ['Broken pillar', 'Обломок колонны'],
  runeStone: ['Rune standing stone', 'Рунический менгир'],
  ironGrate: ['Iron floor grate', 'Напольная решётка'],
  rolledBedroll: ['Rolled bedroll', 'Свёрнутый спальник'],
  cookpot: ['Tripod cookpot', 'Котелок на треноге'],
  firewoodStack: ['Firewood stack', 'Поленница'],
  packBasket: ['Travelling packbasket', 'Походная корзина'],
  leatherPavilion: ['Leather pavilion', 'Кожаный шатёр'],
  campBench: ['Split-log bench', 'Лавка из полубревна'],
  scribeDesk: ['Scribe’s desk', 'Стол писца'],
  apothecaryShelf: ['Apothecary shelf', 'Аптекарская полка'],
  loom: ['Weaving loom', 'Ткацкий станок'],
  ironAnvil: ['Iron anvil', 'Кузнечная наковальня'],
  bakingOven: ['Brick bread oven', 'Кирпичная хлебная печь'],
  waterTrough: ['Water trough', 'Поилка для скота'],
};

const thumbnailUrls = new Map<string,string>();
function propThumbnailUrl(id: MapProp, projection: MapDocument['projection']) {
  const key = projection + '/' + id;
  let url = thumbnailUrls.get(key);
  if (!url) { url = mapImageUrl(mapPropThumbnail(id, projection)); thumbnailUrls.set(key,url); }
  return url;
}

function download(filename: string, data: Blob) {
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url; link.download = filename; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function exportImage(doc: MapDocument, grid: boolean, roofs: boolean, lighting: boolean, scale: number, structure?: BuildingPreview) {
  const image = new Image();
  image.src = mapImageUrl(renderMapSvg(doc, { projection: doc.projection, studio: true, roofs, lighting, grid, standalone: true, ...(structure && { structure }) }));
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(8192, Math.round(image.naturalWidth * scale));
  canvas.height = Math.round(image.naturalHeight * canvas.width / image.naturalWidth);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('CANVAS_UNAVAILABLE');
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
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
  const [favorites, setFavorites] = useState(false);
  const [folder, setFolder] = useState('');
  const [projection, setProjection] = useState('');
  const recentKey = 'everdoor.map-library.recent.' + props.ownerId;
  const [recent, setRecent] = useState<string[]>(() => {
    try { const ids: unknown = JSON.parse(localStorage.getItem(recentKey) ?? '[]');
      return Array.isArray(ids) ? ids.filter((id): id is string=>typeof id==='string').slice(0,100) : [];
    } catch { return []; }
  });
  useEffect(()=>{
    if (!project || project.id !== id || project.archivedAt) return;
    setRecent(ids=>{
      const next=[project.id,...ids.filter(v=>v!==project.id)].slice(0,100);
      try { localStorage.setItem(recentKey,JSON.stringify(next)); } catch { /* The current session still has its ordering. */ }
      return next;
    });
  },[project,id,recentKey]);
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
      const { project: next } = await api<{ project: MapProject }>(mapLibraryPath, { method: 'POST', body: JSON.stringify(pinMapDocument(doc)) });
      setCreate(false); onOpen(next.id);
    } catch (cause) { setError((cause as Error).message); } finally { setBusy(false); }
  }

  async function rowAction(row: MapProjectRow, action: 'archive' | 'copy') {
    setBusy(true); setError('');
    try {
      const init = action === 'copy' ? { method: 'POST' } : { method: 'PUT', body: JSON.stringify({ revision: row.revision, archived: !row.archivedAt }) };
      const { project: result } = await api<{ project: MapProject }>(mapLibraryPath + '/' + row.id + '/' + action, init);
      if (action === 'copy') onOpen(result.id);
      else setRows(current => current.map(item => item.id === row.id ? { ...result, library:result.document.library, projection:result.document.projection } : item));
    } catch (cause) { setError((cause as Error).message); } finally { setBusy(false); }
  }

  async function importProject(source: File) {
    setError('');
    try {
      await createProject(await decodeMapProject(source));
    } catch { setError(tr('Invalid map format, size or checksum.', 'Неверный формат, размер или контрольная сумма карты.')); }
  }

  if (id && project?.id === id && !project.archivedAt && !loading) {
    return <MapEditor key={project.id} {...props} project={project} onBack={() => onOpen(null)} onCopy={createProject} />;
  }
  const matches = rows.filter(row => Boolean(row.archivedAt) === archived && (!favorites || row.library?.favorite) &&
    (!folder || row.library?.folder === folder) && (!projection || row.projection === projection) &&
    [row.title,row.library?.category,...row.library?.tags ?? []].join(' ').toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  if (sort === 'opened') {
    const order = new Map(recent.map((id,index)=>[id,index]));
    matches.sort((a,b)=>(order.get(a.id)??1000)-(order.get(b.id)??1000));
  }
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
        <select aria-label={tr('Folder', 'Папка')} value={folder} onChange={event => setFolder(event.target.value)}><option value="">{tr('All folders', 'Все папки')}</option>
          {[...new Set(rows.map(row => row.library?.folder).filter(Boolean))].sort().map(v => <option key={v}>{v}</option>)}</select>
        <select aria-label={tr('Filter projection', 'Фильтр по проекции')} value={projection} onChange={event => setProjection(event.target.value)}><option value="">{tr('Both views', 'Обе проекции')}</option><option value="TOP_DOWN">2D</option><option value="DIMETRIC">2.5D</option></select>
        <label className="map-check"><input type="checkbox" checked={favorites} onChange={event => setFavorites(event.target.checked)} />{tr('Favorites', 'Избранное')}</label>
        <select aria-label={tr('Sort maps', 'Сортировка карт')} value={sort} onChange={event => setSort(event.target.value)}><option value="recent">{tr('Recently edited', 'Недавно изменённые')}</option><option value="opened">{tr('Recently opened', 'Недавно открытые')}</option><option value="title">{tr('Name', 'Название')}</option></select>
        <label className="map-check"><input type="checkbox" checked={archived} onChange={event => setArchived(event.target.checked)} />{tr('Archive', 'Архив')}</label>
      </div>
      {!matches.length && !loading && <p className="map-empty">{tr('Create a blank map or start with an editable example.', 'Создайте пустую карту или возьмите редактируемый пример.')}</p>}
      <ul className="map-project-list">{matches.map(row => <li key={row.id}><img loading="lazy" className="map-project-thumb" alt="" width="80" height="50" src={mapLibraryPath+'/'+row.id+'/thumbnail?r='+row.revision}/><div>
        <button className="map-project-name" disabled={Boolean(row.archivedAt)} onClick={() => onOpen(row.id)}>{row.title}</button>
        <small>{row.library?.prefab && (tr('Prefab', 'Заготовка') + ' · ')}{tr('Revision', 'Ревизия')} {row.revision} · {new Date(row.updatedAt).toLocaleDateString(language)}</small></div>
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

let editorClipboard: MapClipboard | null = null;

type EditorProps = Props & { project: MapProject; onBack: () => void; onCopy: (doc: MapDocument) => Promise<void> };
function MapEditor({ project, ownerId, language, campaigns, onBack, onClose, onCopy, onScene, onOpen }: EditorProps) {
  const ru = language === 'ru';
  const tr = (en: string, russian: string) => ru ? russian : en;
  const draft = useMapDraft(ownerId, project);
  const fullDocument = draft.document;
  const [level, setLevel] = useState<BuildingSelection>();
  const [buildingsOpen, setBuildingsOpen] = useState(false);
  const [cutaway, setCutaway] = useState(true);
  const [reshaping, setReshaping] = useState(false);
  const [stair, setStair] = useState<{ fromLevelId: string; toLevelId: string; from?: MapPoint }>();
  const building = fullDocument.buildings?.find(item => item.id === level?.buildingId);
  const floor = building?.floors.find(item => item.id === level?.levelId) ?? building?.floors[0];
  const floorId = building && floor ? floorRootId(building, floor.id) : undefined;
  const doc = useMemo(() => floorView(fullDocument, floorId), [fullDocument, floorId]);
  const commit = (update: MapDocument | ((current: MapDocument) => MapDocument), restore = false) => {
    if (restore) { setLevel(undefined); draft.commit(update, true); return; }
    const next = typeof update === 'function' ? update(doc) : update;
    if (next === doc) return;
    const merged = mergeFloor(fullDocument, next, floorId);
    if (!mapDocumentSchema.safeParse(merged).success) {
      setError(tr('This edit crosses the floor boundary or conflicts with its geometry.', 'Правка выходит за границу этажа или конфликтует с его геометрией.'));
      return;
    }
    draft.commit(current => {
      if (current === fullDocument || typeof update !== 'function') return merged;
      const viewed = floorView(current, floorId);
      const concurrent = update(viewed);
      return concurrent === viewed ? current : mergeFloor(current, concurrent, floorId);
    });
  };
  const library = doc.library ?? { folder: '', category: '', tags: [], favorite: false };
  const organize = (change: Partial<typeof library>) => commit({ ...doc, library: { ...library, ...change } });
  const [prefab, setPrefab] = useState<MapClipboard>();
  const [kit, setKit] = useState<BuildingKit>();
  const [resourceId, setResourceId] = useState<string>();
  const [pngScale, setPngScale] = useState(1);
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
  const [scatterChoices, setScatterChoices] = useState<MapProp[]>([]);
  const [scatterSpacing, setScatterSpacing] = useState(36);
  const [scatterScale, setScatterScale] = useState(.25);
  const [scatterRotate, setScatterRotate] = useState(true);
  const [endWidth, setEndWidth] = useState<number>();
  const [feather, setFeather] = useState(16);
  const [shoulder, setShoulder] = useState<MapMaterial>('dryGrass');
  const [lightTint, setLightTint] = useState('#ffc080');
  const [lightIntensity, setLightIntensity] = useState(.85);
  const [aspectLocked, setAspectLocked] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [grid, setGrid] = useState(true);
  const [roofs, setRoofs] = useState(true);
  const [lights, setLights] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const workspace = useRef<HTMLElement>(null);
  useEffect(() => {
    const update = () => setFullscreen(document.fullscreenElement === workspace.current);
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);
  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement === workspace.current) await document.exitFullscreen();
      else await workspace.current?.requestFullscreen();
    } catch {
      setError(tr('Full screen is unavailable in this browser window.', 'Полноэкранный режим недоступен в этом окне.'));
    }
  };
  const [panel, setPanel] = useState<'publish' | 'history' | null>(null);
  const [target, setTarget] = useState(campaigns.find(entry => entry.role !== 'PLAYER')?.campaign.id ?? '');
  const [publication, setPublication] = useState<{ campaignId: string; sceneId: string; revision: number; projection: MapDocument['projection'] } | null>(null);
  const publishedCurrent = publication && !draft.changed && publication.campaignId===target && publication.revision===draft.revision && publication.projection===doc.projection;
  const [revisionList, setRevisionList] = useState<{ revision: number; createdAt: string }[]>([]);
  const [error, setError] = useState('');
  const [publishing, setPublishing] = useState(false);
  const receipt = useRef<{ key: string; requestId: string } | null>(null);
  const focusSelection = useRef<((ids: Set<string>) => void) | null>(null);
  const fit = useRef<(() => void) | null>(null);
  const locked = useMemo(() => new Set<string>(doc.layers.filter(item => item.locked).map(item => item.id)), [doc.layers]);
  const readable = (key: MapProp | MapMaterial) => names[key][ru ? 1 : 0];
  const defaultPropLayer = (value: MapProp): MapLayer['id'] => {
    if (value === 'roof') return 'ROOFS';
    const groups = { nature: 'NATURE', construction: 'STRUCTURES', interior: 'FURNITURE', camp: 'DECORATIONS', light: 'DECORATIONS' } as const;
    return groups[mapPropArt[value].category];
  };
  const chooseTool = (next: MapTool) => {
    setError(''); setKit(undefined); setStair(undefined); setReshaping(false); setTool(next);
    const suggested = next === 'object' || next === 'scatter' ? defaultPropLayer(asset) : preferredLayer[next];
    if (suggested) setLayer(suggested);
    if (next === 'road' || next === 'water') {
      setMaterial(next === 'road' ? 'earth' : 'shallows');
      setShoulder(next === 'road' ? 'dryGrass' : 'sand');
      setEndWidth(undefined);
    }
    if (next === 'room' || next === 'polygonRoom') setMaterial('wood');
  };
  const pickFloor = (buildingId: string, levelId?: string) => {
    const target = fullDocument.buildings?.find(item => item.id === buildingId);
    setLevel(target ? { buildingId, levelId: levelId ?? target.floors[0]!.id } : undefined);
    setSelected(new Set()); chooseTool('select');
  };
  const changeStructure = (next: MapDocument) => {
    if (!mapDocumentSchema.safeParse(next).success) {
      setError(tr('The building geometry does not fit on this floor.', 'Геометрия здания выходит за границы этажа.'));
      return false;
    }
    setError(''); draft.commit(next); return true;
  };
  const changeBuilding = (value: MapBuilding) => {
    const heights = new Map(value.floors.map(item => [item.surfaceId, item.height]));
    const prior = new Map(building?.floors.map(item => [item.surfaceId, item.height]));
    changeStructure({ ...updateBuilding(fullDocument, value), elements: fullDocument.elements.map(item => {
      if (item.kind === 'AREA') {
        const updated = value.floors.find(floor => floor.surfaceId === item.id);
        const previous = building?.floors.find(floor => floor.surfaceId === item.id);
        return updated && updated.name !== previous?.name ? { ...item, title: updated.name } : item;
      }
      if (item.kind !== 'BARRIER' || !item.roomId) return item;
      const height = heights.get(item.roomId);
      return height === undefined || height === prior.get(item.roomId) ? item : { ...item, elevation: height };
    }) });
  };
  const beginBuilding = () => { pickFloor(''); setBuildingsOpen(true); chooseTool('building'); };
  const beginStair = (toLevelId: string) => {
    if (!floor) return;
    chooseTool('stairs'); setStair({ fromLevelId: floor.id, toLevelId });
  };
  const mediaCapacity = tr('This map has reached its artwork limit.', 'Достигнут лимит ресурсов карты.');
  const pickMedia = (resource: ImportedMapResource) => {
    if (tool !== 'scatter' || resource.kind !== 'PROP') chooseTool(resource.kind === 'PROP' ? 'object' : 'brush');
    setResourceId(resource.id);
    setLayer(mediaLayer(resource));
  };
  const attachMedia = (resource: ImportedMapResource) => {
    const linked = includeMedia(doc, resource);
    if (!linked) { setError(mediaCapacity); return; }
    if (linked.document !== doc) commit(current => includeMedia(current, linked.resource)?.document ?? current);
    pickMedia(linked.resource);
  };
  const canReplaceMedia = doc.elements.some(element => selected.has(element.id) && !element.locked &&
    !locked.has(element.layer) && element.kind !== 'BARRIER');
  const replaceMedia = (resource: ImportedMapResource) => {
    const eligible = (element: MapDocument['elements'][number]) => selected.has(element.id) && !element.locked &&
      !locked.has(element.layer) && element.kind !== 'BARRIER' && (element.kind === 'PROP') === (resource.kind === 'PROP');
    if (!doc.elements.some(eligible)) {
      setError(tr('Select an unlocked object or surface of the same kind.', 'Выделите незаблокированный объект или покрытие подходящего вида.'));
      return;
    }
    const linked = includeMedia(doc, resource);
    if (!linked) { setError(mediaCapacity); return; }
    setError('');
    commit(current => {
      const resolved = includeMedia(current, linked.resource);
      return resolved ? { ...resolved.document, elements: current.elements.map(element =>
        eligible(element) ? { ...element, resourceId: resolved.resource.id } : element) } : current;
    });
  };
  const dropMedia = async (value: string, point: MapPoint) => {
    const pin = readMediaDrag(value);
    if (!pin) return;
    try {
      const resource = await fetchMediaResource(pin);
      const targetLayer = mediaLayer(resource);
      const hit = [...doc.elements].reverse().find(item => (item.kind === 'STROKE' || item.kind === 'PATH' || item.kind === 'AREA') &&
        !locked.has(item.layer) && !item.locked && hitElement(item, point, 0));
      if (resource.kind === 'MATERIAL' && !hit) {
        setError(tr('Drop the material on an editable surface.', 'Перетащите материал на редактируемую поверхность.')); return;
      }
      if (resource.kind === 'PROP' && (locked.has(targetLayer) || doc.elements.length >= mapLimits.elements)) {
        setError(tr('Unlock the target layer or free space for the object.', 'Разблокируйте слой или освободите место для объекта.')); return;
      }
      if (!includeMedia(doc, resource)) { setError(mediaCapacity); return; }
      setError('');
      commit(current => {
        const linked = includeMedia(current, resource);
        if (!linked) return current;
        if (resource.kind === 'MATERIAL') return { ...linked.document, elements: current.elements.map(item =>
          item.id === hit?.id ? { ...item, resourceId: linked.resource.id } : item) };
        if (current.elements.length >= mapLimits.elements || current.layers.find(item => item.id === targetLayer)?.locked) return current;
        const placed = placeProp('crate', point, targetLayer);
        return { ...linked.document, elements: [...current.elements, { ...placed, resourceId: linked.resource.id,
          width: resource.width, depth: resource.depth, elevation: resource.elevation }] };
      });
      void recordMediaUse(pin).catch(() => undefined);
    } catch { setError(tr('Could not load this artwork. Try again.', 'Не удалось загрузить изображение. Повторите попытку.')); }
  };
  const draw = (points: { x: number; y: number }[]) => {
    if (tool === 'building') {
      if (reshaping && building && floor) {
        const next = reshapeFloor(fullDocument, building, floor, points);
        if (!next) { setError(tr('Keep objects and stairs within the contour. Remove perimeter openings before redrawing.', 'Оставьте объекты и лестницы внутри контура. Перед изменением уберите проёмы наружной стены.')); return; }
        changeStructure(next);
      } else {
        const resource = doc.resources?.find(r => r.id === resourceId && r.kind === 'MATERIAL');
        const result = addBuilding(fullDocument, points, tr('Building', 'Здание') + ' ' + ((fullDocument.buildings?.length ?? 0) + 1), tr('Ground floor', 'Первый этаж'), 'wood', resource?.id);
        if (!result) { setError(tr('Choose a free contour and unlock the wall and floor layers.', 'Выберите свободный контур и разблокируйте слои стен и пола.')); return; }
        changeStructure(result.document); setLevel({ buildingId: result.building.id, levelId: result.floor.id });
      }
      chooseTool('select'); return;
    }
    if (tool === 'stairs' && stair && building && floor && points[0]) {
      const point = fitMapPoint(points[0], doc);
      if (!buildingContains(floor.contour, point)) { setError(tr('Place the landing inside the floor.', 'Поставьте лестничную площадку внутри этажа.')); return; }
      if (!stair.from) {
        setStair({ ...stair, from: point }); setLevel({ buildingId: building.id, levelId: stair.toLevelId }); setError(''); return;
      }
      changeBuilding({ ...building, stairs: [...building.stairs, { ...stair, from: stair.from, to: point, id: uid(), radius: Math.max(12, doc.grid.size * .73), direction: 'BOTH', open: true }] });
      chooseTool('select'); return;
    }
    if (tool === 'prefab' && prefab && points[0]) { paste(prefab, points[0]); return; }
    if (kit && tool === 'room' && points[0]) {
      const pieces = placeBuilding(doc, kit, points[0]);
      const next = { ...doc, elements: [...doc.elements, ...pieces] };
      if (!pieces.length || !mapDocumentSchema.safeParse(next).success) { setError(tr('Choose free space and unlock the required layers.', 'Выберите свободное место и разблокируйте нужные слои.')); return; }
      commit(next); setKit(undefined); setTool('select'); setSelected(new Set([pieces[0]!.id])); return;
    }
    if (floor && (tool === 'room' || tool === 'polygonRoom' || tool === 'wall') && !buildingContainsGeometry(floor.contour, points)) {
      setError(tr('Keep the room and walls inside the floor contour.', 'Размещайте комнаты и стены внутри контура этажа.')); return;
    }
    const next = applyMapTool(doc, points, { tool, layer, material, asset, width, opacity, soft, square, smooth, density, lightTint, lightIntensity,
      route: tool === 'road' || tool === 'water' ? { widthEnd: endWidth ?? width, feather, shoulder } : undefined,
      scatter: tool === 'scatter' ? { choices: scatterChoices, spacing: scatterSpacing, scale: scatterScale, rotate: scatterRotate,
        ...(floor && { allowed: (point: MapPoint) => buildingContains(floor.contour, point) }) } : undefined,
    });
    if (tool === 'polygonRoom') {
      if (next === doc || !mapDocumentSchema.safeParse(next).success) { setError(tr('Choose a simple perimeter with distinct corners and unlocked wall and floor layers.', 'Укажите непересекающийся контур и разблокируйте слои пола и стен.')); return; }
      commit(next); setTool('select'); setSelected(new Set([next.elements[doc.elements.length]!.id])); setError(''); return;
    }
    if (next === doc && (tool === 'door' || tool === 'window')) setError(tr('Choose a wall with enough space on both sides of the opening.', 'Укажите стену, на которой достаточно места по обе стороны проёма.'));
    else {
      const resource = doc.resources?.find(r => r.id === resourceId);
      const old = new Map(doc.elements.map(e => [e.id,e]));
      const elements = resource ? next.elements.map(e => {
        if (old.has(e.id) && (tool !== 'fill' || old.get(e.id)===e)) return e;
        if (e.kind === 'PROP' && resource.kind === 'PROP') {
          const scale = tool === 'scatter' ? e.width / mapPropArt[e.asset].width : 1;
          return { ...e, resourceId: resource.id, width: resource.width * scale, depth: resource.depth * scale, elevation: resource.elevation * scale };
        }
        if (resource.kind === 'MATERIAL' && (e.kind === 'STROKE' || e.kind === 'PATH' || e.kind === 'AREA')) return { ...e, resourceId: resource.id };
        return e;
      }) : next.elements;
      setError(''); commit({ ...next, elements });
    }
  };
  const remove = () => {
    const structural = new Set(fullDocument.buildings?.flatMap(item => item.floors.map(value => value.surfaceId)));
    if ([...selected].some(id => structural.has(id))) {
      setError(tr('To change a building outline, redraw its floor contour.', 'Чтобы изменить границы здания, перечертите контур этажа.')); return;
    }
    commit(current => removeMapSelection(current, selected));
    setSelected(new Set());
  };
  const copy = () => { editorClipboard = captureSelection(ownerId, doc, selected); };
  const paste = (clip = editorClipboard, at?: MapPoint) => {
    if (!clip || clip.ownerId !== ownerId) return;
    const result = pasteSelection(doc, clip, at);
    if ('error' in result) {
      const errors = {
        locked: tr('Unlock the destination layers before pasting.', 'Для вставки разблокируйте целевые слои.'),
        visibility: tr('Match the destination layer privacy and visibility to the source before pasting.', 'Перед вставкой установите для целевых слоёв такую же приватность и видимость, как в источнике.'),
        capacity: tr('The selection exceeds the map capacity.', 'Выделение превышает допустимую ёмкость карты.'),
        fit: tr('The selection does not fit here.', 'Выделение нельзя вставить в эту карту.'),
        empty: tr('Choose an editable element to copy.', 'Выберите редактируемый элемент для копирования.'),
      };
      setError(errors[result.error]); return;
    }
    setError(''); commit(result.document); setSelected(result.ids); setTool('select'); setPrefab(undefined);
  };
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
      setPublication({ campaignId: target, sceneId: result.sceneId, revision, projection:doc.projection });
    } catch (cause) { setError((cause as Error).message); } finally { setPublishing(false); }
  }

  const proceed = (action: () => void) => {
    if (draft.changed && !window.confirm(tr('Leave the editor? Unsaved edits are kept in this tab.', 'Выйти из редактора? Несохранённые правки сохранятся в этой вкладке.'))) return;
    action();
  };
  const json = async () => download(doc.title + '.everdoor.json', new Blob([await encodeMapProject(fullDocument)], { type: 'application/json' }));
  const active = doc.layers.find(item => item.id === layer)!;
  const stateText = {
    saved: tr('Saved', 'Сохранено'), saving: tr('Saving…', 'Сохранение…'), unsaved: tr('Unsaved changes', 'Есть несохранённые правки'),
    error: tr('Save failed. Retry or export your draft.', 'Сохранение не удалось. Повторите или экспортируйте черновик.'),
    conflict: tr('A newer revision exists. Save your changes as a copy or export them.', 'Есть более свежая ревизия. Сохраните изменения как копию или экспортируйте их.'),
  }[draft.state];
  return <section ref={workspace} className="map-editor" data-workspace-dirty={draft.changed} onKeyDown={event => {
    if ((event.target as Element).closest('input, textarea, select, button') || event.repeat) return;
    const cmd = event.ctrlKey || event.metaKey, pressed = event.key.toLowerCase();
    if (cmd && pressed === 'z') { event.preventDefault(); if (event.shiftKey) draft.redo(); else draft.undo(); }
    if (cmd && pressed === 'y') { event.preventDefault(); draft.redo(); }
    if (cmd && pressed === 's') { event.preventDefault(); void draft.save(); }
    if (cmd && pressed === 'c' && selected.size) { event.preventDefault(); copy(); }
    if (cmd && pressed === 'd' && selected.size) { event.preventDefault(); copy(); paste(); }
    if (cmd && pressed === 'v' && editorClipboard?.ownerId === ownerId) { event.preventDefault(); paste(); }
    if (event.key === 'Delete') remove();
    if (event.key === 'Escape') { setSelected(new Set()); setPanel(null); }
  }}>
    <header className="map-editor-heading">
      <button className="back-link" onClick={() => proceed(onBack)}>← {tr('Map library', 'Библиотека карт')}</button>
      <h1 data-workspace-title data-workspace-id={project.id}>{doc.title}</h1>
      <div className="map-actions">
        <button aria-pressed={doc.projection === 'TOP_DOWN'} disabled={doc.projectionLock === 'DIMETRIC'} onClick={() => commit({ ...doc, projection: 'TOP_DOWN' })}>2D</button>
        <button aria-pressed={doc.projection === 'DIMETRIC'} disabled={doc.projectionLock === 'TOP_DOWN'} onClick={() => commit({ ...doc, projection: 'DIMETRIC' })}>2.5D</button>
      </div>
      <div className="map-actions map-project-actions">
        <button disabled={!draft.canUndo} onClick={draft.undo}>{tr('Undo', 'Отменить')}</button>
        <button disabled={!draft.canRedo} onClick={draft.redo}>{tr('Redo', 'Повторить')}</button>
        <button disabled={!draft.changed || draft.state === 'saving' || draft.state === 'conflict'} onClick={() => void draft.save()}>{tr('Save', 'Сохранить')}</button>
        <button onClick={() => setPanel(panel === 'history' ? null : 'history')}>{tr('History', 'История')}</button>
        <button className="button primary" onClick={() => setPanel(panel === 'publish' ? null : 'publish')}>{tr('Publish scene', 'Опубликовать сцену')}</button>
      </div>
    </header>
    <div className="map-workspace">
      <nav className="map-tools" aria-label={tr('Map tools', 'Инструменты карты')}>
        {toolGroups.map(group => <div className="map-tool-group" role="group" aria-label={group.title[ru ? 1 : 0]} key={group.title[0]}>
          <span>{group.title[ru ? 1 : 0]}</span>
          {group.tools.map(value => <button key={value} title={toolNames[value][ru ? 2 : 1]} aria-label={toolNames[value][ru ? 2 : 1]} aria-pressed={value === tool}
            onClick={() => chooseTool(value)}>{toolNames[value][0]}</button>)}
        </div>)}
        <div className="map-tool-group" role="group" aria-label={tr('Game geometry', 'Игровая геометрия')}>
          <span>{tr('Game', 'Игра')}</span>
          <button title={tr('Game geometry', 'Игровая геометрия')} aria-label={tr('Game geometry', 'Игровая геометрия')} aria-pressed={layer === 'GM_GEOMETRY'}
            onClick={() => { chooseTool('wall'); setLayer('GM_GEOMETRY'); setRightOpen(true); }}>◇</button>
        </div>
        <div className="map-tool-group" role="group" aria-label={tr('Floors and roofs', 'Полы и крыши')}>
          <span>{tr('Levels', 'Уровни')}</span>
          <button title={tr('Buildings and floors', 'Здания и этажи')} aria-label={tr('Buildings and floors', 'Здания и этажи')} aria-pressed={buildingsOpen}
            onClick={() => { setBuildingsOpen(!buildingsOpen); setRightOpen(true); }}>▱</button>
          <button title={tr('Roof preview', 'Видимость крыш')} aria-label={tr('Roof preview', 'Видимость крыш')} aria-pressed={roofs}
            onClick={() => setRoofs(!roofs)}>⌂</button>
        </div>
      </nav>
      {leftOpen && <aside className="map-assets">
        <h2>{tr('Materials', 'Материалы')}</h2>
        <div className="map-materials">{materialIds.map(value => <button key={value} title={readable(value)} aria-label={readable(value)} aria-pressed={material === value}
          style={{ backgroundColor: materialArt[value][0] }} onClick={() => { setMaterial(value); setResourceId(undefined); }} />)}</div>
        <details><summary>{tr('Building kits', 'Заготовки зданий')}</summary><div className="map-actions">{(Object.keys(buildingKits) as BuildingKit[]).map(key =>
          <button key={key} aria-pressed={kit===key} onClick={() => { chooseTool('room'); setKit(key); setResourceId(undefined); }}>{buildingKits[key].title[ru ? 1 : 0]}</button>)}</div>
          {kit && <p>{tr('Click the map to place the building.', 'Щёлкните на карте, чтобы поставить здание.')}</p>}</details>
        <PrefabShelf ownerId={ownerId} projectId={project.id} doc={doc} selected={selected} tr={tr} placing={tool === 'prefab'}
          place={clip => { chooseTool('prefab'); setPrefab(clip); }} edit={id => proceed(() => onOpen(id))} />
        <ResourceLibrary projectId={project.id} remove={id => { commit(current => current.elements.some(e => e.resourceId===id) ? current :
            { ...current, resources:current.resources?.filter(r=>r.id!==id) }); setResourceId(undefined); }} doc={doc} ru={ru} active={resourceId}
          add={resource => commit(current => ({ ...current, resources: [...current.resources ?? [], resource] }))}
          pick={pickMedia} attach={attachMedia} replace={replaceMedia} canReplace={canReplaceMedia} />
        {doc.resources?.some(resource => !resource.media) && <button type="button" onClick={() => commit(current => ({ ...current }))}>
          {tr('Move old artwork to the library', 'Перенести старые изображения в медиатеку')}
        </button>}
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
            onClick={() => { setResourceId(undefined); setAsset(value); setTool(tool === 'scatter' ? 'scatter' : 'object'); setLayer(defaultPropLayer(value)); }}>
            <img loading="lazy" src={propThumbnailUrl(value, doc.projection)} alt="" /><span>{readable(value)}</span>
          </button>)}</div>
      </aside>}
      <MapViewport key={doc.projection + doc.width + '/' + doc.height} doc={doc} structure={{
        buildings: fullDocument.buildings ?? [], levelId: floor?.id, cutaway,
        instruction: stair ? (stair.from ? tr('Choose the upper landing.', 'Укажите верхнюю площадку.') : tr('Choose the lower landing.', 'Укажите нижнюю площадку.')) : undefined,
      }} tool={tool} selected={selected} grid={grid} roofs={roofs} lights={lights} locked={locked} fitRef={fit} focusRef={focusSelection} ru={ru}
        select={setSelected} draw={draw} commit={commit} report={setError} aspectLocked={aspectLocked} remove={remove} duplicate={() => { copy(); paste(); }}
        drop={(id, point, isMedia) => {
          if (isMedia) { void dropMedia(id, point); return; }
          const prop = propIds.find(value => value === id);
          if (!prop || doc.elements.length >= mapLimits.elements || locked.has(defaultPropLayer(prop))) return;
          commit({ ...doc, elements: [...doc.elements, placeProp(prop, point, defaultPropLayer(prop))] });
        }}
        sample={point => {
          const hit = [...doc.elements].reverse().find(item => 'material' in item && hitElement(item, point, 0));
          setMaterial(hit && 'material' in hit ? hit.material : doc.ground); setTool('brush'); setLayer('TERRAIN');
        }} />
      {rightOpen && <aside className="map-inspector">
        <BuildingControls buildings={fullDocument.buildings ?? []} building={building} floor={floor} tr={tr} open={buildingsOpen || Boolean(building)}
          cutaway={cutaway} setCutaway={setCutaway} select={pickFloor} change={changeBuilding} create={beginBuilding} beginStair={beginStair}
          reshape={() => { chooseTool('building'); setReshaping(true); }}
          addFloor={copyFloor => {
            if (!building || !floor) return;
            const result = createFloor(fullDocument, building, floor, tr('Floor', 'Этаж') + ' ' + (building.floors.length + 1), copyFloor);
            if (!result) { setError(tr('Could not copy this floor within map limits.', 'Не удалось создать этаж в пределах лимитов карты.')); return; }
            if (changeStructure(result.document)) {
              setSelected(new Set()); setLevel({ buildingId: building.id, levelId: result.floor.id }); setCutaway(true); chooseTool('select');
            }
          }}
          removeFloor={() => {
            if (!building || !floor) return;
            const next = removeFloor(fullDocument, building, floor.id);
            if (next && changeStructure(next)) pickFloor(building.id);
            else setError(tr('Unlock the floor objects before removing the floor.', 'Снимите блокировку объектов перед удалением этажа.'));
          }} />
        <ObjectInspector doc={doc} selected={selected} select={ids => { setSelected(ids); setTool('select'); }}
          commit={commit} duplicate={() => { copy(); paste(); }} remove={remove} tr={tr} name={readable}
          layerName={id => layerNames[id][ru ? 1 : 0]} aspectLocked={aspectLocked} setAspectLocked={setAspectLocked} />
        {selected.size > 0 && <div className="map-actions">
          <button onClick={() => focusSelection.current?.(selected)}>{tr('Center selection', 'К выделению')}</button>
          {selected.size > 1 && doc.elements.filter(item => selected.has(item.id) && !locked.has(item.layer)).length === selected.size && <button onClick={() => {
            const groupId = uid();
            commit({ ...doc, elements: doc.elements.map(item => selected.has(item.id) ? { ...item, groupId } : item) });
          }}>{tr('Group', 'Сгруппировать')}</button>}
          {doc.elements.some(item => selected.has(item.id) && item.groupId && !locked.has(item.layer)) && <button onClick={() => {
            const groups = new Set(doc.elements.filter(item => selected.has(item.id) && item.groupId).map(item => item.groupId));
            commit({ ...doc, elements: doc.elements.map(item => item.groupId && groups.has(item.groupId) && !locked.has(item.layer) ? { ...item, groupId: undefined } : item) });
          }}>{tr('Ungroup', 'Разгруппировать')}</button>}
        </div>}
        {(['brush', 'road', 'water', 'scatter', 'light', 'erase'] as const).some(value => value === tool) &&
        <details key={tool} open={selected.size === 0} className="map-tool-settings"><summary>{toolNames[tool][ru ? 2 : 1]}</summary>
          <label>{tool === 'light' || tool === 'scatter' ? tr('Radius / area', 'Радиус / область') : tr('Size / radius', 'Размер / радиус')}<input type="range" min={16} max={512} value={width} onChange={event => setWidth(Number(event.target.value))} /><output>{width}</output></label>
          {tool === 'brush' && <><label>{tr('Intensity', 'Интенсивность')}<input type="range" min=".05" max="1" step=".05" value={opacity} onChange={event => setOpacity(Number(event.target.value))} /></label>
            <label className="map-check"><input type="checkbox" checked={square} onChange={event => setSquare(event.target.checked)} />{tr('Square brush', 'Квадратная кисть')}</label>
            <label className="map-check"><input type="checkbox" checked={soft} onChange={event => setSoft(event.target.checked)} />{tr('Soft edge', 'Мягкий край')}</label></>}
          {(tool === 'road' || tool === 'water') && <>
            <label className="map-check"><input type="checkbox" checked={smooth} onChange={event => setSmooth(event.target.checked)} />{tr('Smooth path', 'Плавная линия')}</label>
            <label>{tr('End width', 'Ширина в конце')}<input type="range" min={8} max={512} value={endWidth ?? width} onChange={event => setEndWidth(Number(event.target.value))} /></label>
            <label>{tr('Edge blend', 'Переход по краям')}<input type="range" min={0} max={64} value={feather} onChange={event => setFeather(Number(event.target.value))} /></label>
            <label>{tr('Edge material', 'Покрытие края')}<select value={shoulder} onChange={event => setShoulder(event.target.value as MapMaterial)}>
              {materialIds.map(id => <option key={id} value={id}>{readable(id)}</option>)}
            </select></label>
          </>}
          {tool === 'scatter' && <>
            <label>{tr('Density', 'Плотность')}<input type="range" min={1} max={40} value={density} onChange={event => setDensity(Number(event.target.value))} /></label>
            <label>{tr('Minimum spacing', 'Минимальное расстояние')}<input type="range" min={8} max={144} value={scatterSpacing} onChange={event => setScatterSpacing(Number(event.target.value))} /></label>
            <label>{tr('Size variation', 'Разброс размера')}<input type="range" min={0} max={.55} step={.05} value={scatterScale} onChange={event => setScatterScale(Number(event.target.value))} /></label>
            <label className="map-check"><input type="checkbox" checked={scatterRotate} onChange={event => setScatterRotate(event.target.checked)} />{tr('Random rotation', 'Случайный поворот')}</label>
            {!resourceId && <label>{tr('Scatter objects', 'Объекты рассеивания')}<select multiple size={5} value={scatterChoices} onChange={event =>
              setScatterChoices(Array.from(event.target.selectedOptions, option => option.value as MapProp))}>
              {propIds.filter(id => mapPropArt[id].category === 'nature').map(id => <option key={id} value={id}>{readable(id)}</option>)}
            </select></label>}
          </>}
          {tool === 'light' && <><label>{tr('Color', 'Цвет')}<input type="color" value={lightTint} onChange={event => setLightTint(event.target.value)} /></label>
            <label>{tr('Intensity', 'Интенсивность')}<input type="range" min=".1" max="1" step=".05" value={lightIntensity} onChange={event => setLightIntensity(Number(event.target.value))} /></label></>}
        </details>}
        <details open className="map-layer-panel"><summary>{tr('Layers', 'Слои')}</summary>
          <select aria-label={tr('Active layer', 'Активный слой')} value={layer} onChange={event => setLayer(event.target.value as MapLayer['id'])}>
            {doc.layers.map(value => <option key={value.id} value={value.id}>{layerNames[value.id][ru ? 1 : 0]}</option>)}
          </select><details className="map-layer-options"><summary>{tr('Layer properties', 'Свойства слоя')}</summary><div className="map-actions">
            <button aria-label={tr('Raise layer', 'Поднять слой')} onClick={() => reorderLayer(1)}>↑</button><button aria-label={tr('Lower layer', 'Опустить слой')} onClick={() => reorderLayer(-1)}>↓</button>
          </div>
          <label className="map-check"><input type="checkbox" checked={active.visible} onChange={event => updateLayer({ ...active, visible: event.target.checked })} />{tr('Visible', 'Показывать')}</label>
          <label className="map-check"><input type="checkbox" checked={active.locked} onChange={event => updateLayer({ ...active, locked: event.target.checked })} />{tr('Locked layer', 'Заблокирован')}</label>
          <label className="map-check"><input type="checkbox" checked={active.private} disabled={active.id === 'GM_GEOMETRY' || active.id === 'HIDDEN'} onChange={event => updateLayer({ ...active, private: event.target.checked })} />{tr('GM only', 'Только ведущему')}</label>
          <label>{tr('Opacity', 'Прозрачность')}<input type="range" min="0" max="1" step=".05" value={active.opacity} onChange={event => updateLayer({ ...active, opacity: Number(event.target.value) })} /></label>
          </details>
        </details>
        <details><summary>{tr('Map settings', 'Настройки карты')}</summary>
          <label>{tr('Name', 'Название')}<input key={doc.title} maxLength={80} defaultValue={doc.title} onBlur={event => { if (event.target.value.trim()) commit({ ...doc, title: event.target.value.trim() }); }} /></label>
          <label>{tr('Folder', 'Папка')}<input key={'folder'+library.folder} maxLength={64} defaultValue={library.folder} onBlur={event => { if (event.target.value.trim() !== library.folder) organize({folder:event.target.value.trim()}); }}/></label>
          <label>{tr('Category', 'Категория')}<input key={'category'+library.category} maxLength={48} defaultValue={library.category} onBlur={event => { if (event.target.value.trim() !== library.category) organize({category:event.target.value.trim()}); }}/></label>
          <label>{tr('Tags (comma separated)', 'Метки через запятую')}<input key={library.tags.join(',')} maxLength={395} defaultValue={library.tags.join(', ')} onBlur={event => {
            const tags = [...new Set(event.target.value.split(',').map(v => v.trim().slice(0,32)).filter(Boolean))].slice(0,12);
            if (tags.join(',') !== library.tags.join(',')) organize({tags});
          }}/></label>
          <label className="map-check"><input type="checkbox" checked={library.favorite} onChange={event => organize({favorite:event.target.checked})}/>{tr('Favorite', 'В избранном')}</label>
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
      <div className="map-actions map-workspace-actions">
        <button aria-pressed={leftOpen} onClick={() => setLeftOpen(!leftOpen)}>{tr('Assets', 'Ресурсы')}</button>
        <button aria-pressed={rightOpen} onClick={() => setRightOpen(!rightOpen)}>{tr('Inspector', 'Свойства')}</button>
        <button onClick={() => fit.current?.()}>{tr('Fit map', 'Вписать')}</button>
        <button aria-label={tr('Full screen', 'Полный экран')} title={tr('Full screen', 'Полный экран')} aria-pressed={fullscreen} onClick={() => void toggleFullscreen()}>⛶</button>
      </div>
      <span role="status">{stateText} · {tr('Revision', 'Ревизия')} {draft.revision}</span>
      <span>{doc.elements.length} / {mapLimits.elements} · {doc.grid.units} {doc.grid.label}</span>
      <div className="map-actions">
        {draft.state === 'conflict' && <button onClick={() => void onCopy({ ...fullDocument, title: doc.title.slice(0, 73) + ' (copy)' })}>{tr('Save as copy', 'Сохранить как копию')}</button>}
        <button onClick={() => void json().catch(cause => setError(cause.message))}>{tr('Export project', 'Экспорт проекта')}</button>
        <select aria-label={tr('PNG resolution', 'Разрешение PNG')} value={pngScale} onChange={event => setPngScale(Number(event.target.value))}><option value={.5}>50%</option><option value={1}>100%</option><option value={2}>200%</option></select>
        <button onClick={() => void exportImage(doc, grid, roofs, lights, pngScale, { buildings: fullDocument.buildings ?? [], levelId: floor?.id, cutaway }).catch(cause => setError(cause.message))}>{tr('Export GM PNG', 'Экспорт PNG ведущего')}</button>
      </div>
    </footer>
    {error && <p className="map-message" role="alert">{error}</p>}
    {panel && <div className="map-dialog" role="dialog" aria-modal="false" aria-label={panel === 'publish' ? tr('Publish map', 'Публикация карты') : tr('Revision history', 'История ревизий')}>
      <button className="map-dialog-close" aria-label={tr('Close panel', 'Закрыть панель')} onClick={() => setPanel(null)}>×</button>
      {panel === 'history' ? <><h2>{tr('Revision history', 'История ревизий')}</h2>
        {revisionList.map(row => <button key={row.revision} onClick={() => void api<{ document: MapDocument }>(mapLibraryPath + '/' + project.id + '/revisions/' + row.revision)
          .then(result => { commit(result.document,true); setSelected(new Set()); setPanel(null); }, cause => setError(cause.message))}>
          {tr('Restore revision', 'Восстановить ревизию')} {row.revision} · {new Date(row.createdAt).toLocaleString(language)}
        </button>)}</> : <><h2>{tr('Publish an independent scene', 'Опубликовать независимую сцену')}</h2>
        <p>{tr('Choose a campaign and create a scene. Open the GM scene, then choose “Show to players” on the table. Your saved map stays editable.', 'Выберите кампанию и создайте сцену. Откройте сцену ведущего и нажмите «Показать игрокам» на столе. Исходную карту можно редактировать.')}</p>
        <PublicationComparison project={project.id} document={fullDocument} revision={draft.revision} dirty={draft.changed} ru={ru} refresh={publication?.sceneId ?? ''} />
        <label>{tr('Campaign', 'Кампания')}<select value={target} onChange={event => setTarget(event.target.value)}>
          <option value="">{tr('Choose a campaign', 'Выберите кампанию')}</option>
          {campaigns.filter(entry => entry.role !== 'PLAYER').map(entry => <option key={entry.campaign.id} value={entry.campaign.id}>{entry.campaign.title}</option>)}
        </select></label>
        <div className="map-actions"><button className="button primary" disabled={!target || publishing || Boolean(publishedCurrent) || draft.state === 'saving' || draft.state === 'conflict'} onClick={() => void publish()}>
          {publishing ? tr('Publishing…', 'Публикация…') : tr('Create scene', 'Создать сцену')}
        </button>
          {!target && <button onClick={() => proceed(onClose)}>{tr('Go to campaigns', 'Перейти к кампаниям')}</button>}
          {publication && publishedCurrent && <p role="status">{tr('Scene ready for the GM. Players still see their current scene.', 'Сцена готова для ведущего. У игроков пока прежняя сцена.')}</p>}
          {publication && publishedCurrent && <button onClick={() => proceed(() => onScene(publication.campaignId, publication.sceneId))}>{tr('Open GM scene', 'Открыть сцену ведущего')}</button>}
        </div></>}
    </div>}
  </section>;
}
