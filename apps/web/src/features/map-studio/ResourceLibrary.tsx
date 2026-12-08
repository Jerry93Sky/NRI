import { api } from '../../services/api';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { importedMapResourceSchema, mapMediaCategory, pinMapDocument, type ImportedMapResource, type MapDocument, type MapMediaItem, mapLimits } from '@nri/contracts/map-studio';

import { MediaCatalog, mapMediaPath, mediaName } from './MediaCatalog';

// Chromium may attach its display profile when it serializes a canvas. Store pixel chunks only.
function pixelWebp(uri: string) {
  const bytes = Uint8Array.from(atob(uri.slice('data:image/webp;base64,'.length)), c => c.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  const output = bytes.slice();
  let end = 12;
  for (let cursor = 12; cursor < bytes.length;) {
    const tag = String.fromCharCode(...bytes.subarray(cursor,cursor+4));
    const length = view.getUint32(cursor + 4, true);
    const next = cursor + 8 + length + length % 2;
    if (next > bytes.length) throw new Error();
    if (['VP8X','ALPH','VP8 ','VP8L'].includes(tag)) {
      output.set(bytes.subarray(cursor,next),end);
      if (tag === 'VP8X') output[end+8] = output[end+8]! & 0x10;
      end += next-cursor;
    }
    cursor = next;
  }
  new DataView(output.buffer).setUint32(4,end-8,true);
  let binary = '';
  for (let i=0;i<end;i+=8192) binary += String.fromCharCode(...output.subarray(i,Math.min(end,i+8192)));
  return 'data:image/webp;base64,' + btoa(binary);
}

export async function raster(file: File) {
  if (file.size > 6 * 1024 * 1024) throw new Error();
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const signature = (offset: number, bytes: number[]) => bytes.every((value, i) => value === header[offset + i]);
  if (!(file.type === 'image/png' && signature(0, [137,80,78,71,13,10,26,10]) ||
        file.type === 'image/jpeg' && signature(0, [255,216,255]) ||
        file.type === 'image/webp' && signature(0, [82,73,70,70]) && signature(8, [87,69,66,80]))) throw new Error();
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = reject; });
    if (image.width * image.height > 16_000_000) throw new Error();
    const scale = Math.min(1, 384 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error();
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/webp', .82);
    if (!data.startsWith('data:image/webp;base64,') || data.length > 128 * 1024) throw new Error();
    return pixelWebp(data);
  } finally { URL.revokeObjectURL(url); }
}

function AnchorPreview({ file, label, x, y, set }: { file: File; label: string; x: number; y: number; set: (x: number, y: number) => void }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return;
    const source = URL.createObjectURL(file);
    setUrl(source);
    return () => URL.revokeObjectURL(source);
  }, [file]);
  return url ? <figure className="map-anchor-preview"><figcaption>{label}</figcaption>
    <span onPointerDown={event => {
      if (event.button !== 0) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      const fraction = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 100) / 100;
      set(fraction((event.clientX - bounds.left) / bounds.width), fraction((event.clientY - bounds.top) / bounds.height));
    }}><img src={url} alt={label}/><i style={{ left: (x * 100) + '%', top: (y * 100) + '%' }}/></span></figure> : null;
}

export function ResourceLibrary({ doc, projectId, ru, add, remove, pick, attach, replace, canReplace, active }: {
  doc: MapDocument; projectId: string; ru: boolean; remove: (id: string) => void; add: (value: ImportedMapResource) => void;
  pick: (value: ImportedMapResource) => void; attach: (value: ImportedMapResource) => void; replace: (value: ImportedMapResource) => void;
  canReplace: boolean; active?: string | undefined;
}) {
  type Row = {projectId:string; projectTitle:string; id:string; name:string; kind:ImportedMapResource['kind']};
  const [library,setLibrary] = useState<Row[]>();
  const [choice,setChoice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [catalogRevision, setCatalogRevision] = useState(0);
  const [versionTarget, setVersionTarget] = useState<MapMediaItem>();
  const importDetails = useRef<HTMLDetailsElement>(null);
  const importRetry = useRef<{ key: string; id: string } | undefined>(undefined);
  const [kind, setKind] = useState<ImportedMapResource['kind']>('PROP');
  const [manualAnchor, setManualAnchor] = useState(false);
  const [anchor, setAnchor] = useState({ x: '0.5', y: '0.5' });
  const [topFile, setTopFile] = useState<File>();
  const [sideFile, setSideFile] = useState<File>();
  const tr = (en: string, russian: string) => ru ? russian : en;
  const importResource = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setError(''); setBusy(true);
    try {
      const first = values.get('top') as File, second = values.get('dimetric') as File;
      const name = String(values.get('name')).trim();
      if (!name) throw new Error();
      const resource: ImportedMapResource = {
        id: crypto.randomUUID(), name, kind,
        category: mapMediaCategory.parse(values.get('category')),
        rights: values.get('rights') === 'OWNED' ? 'OWNED' : 'AUTHORIZED',
        width: Number(values.get('width')), depth: Number(values.get('depth')), elevation: Number(values.get('rise')),
        ...(kind === 'PROP' && manualAnchor ? { anchorX: Number(anchor.x), anchorY: Number(anchor.y) } : {}),
        tags: [...new Set(String(values.get('tags')).split(',').map(s=>s.trim().slice(0,32)).filter(Boolean))].slice(0,8), top: await raster(first),
        ...(second?.size ? { dimetric: await raster(second) } : {}),
      };
      const { media: _media, ...upload } = resource;
      const target = versionTarget ? mapMediaPath + '/' + versionTarget.assetId + '/versions' : mapMediaPath;
      const key = JSON.stringify([target, versionTarget?.version, { ...upload, id: '' }]);
      if (importRetry.current?.key === key) upload.id = importRetry.current.id;
      else importRetry.current = { key, id: upload.id };
      const result = await api<{ resource: unknown }>(target, { method: 'POST', body: JSON.stringify(versionTarget
        ? { expectedVersion: versionTarget.version, resource: upload } : upload) });
      const uploaded = importedMapResourceSchema.parse(result.resource);
      importRetry.current = undefined;
      attach(uploaded); form.reset(); setVersionTarget(undefined); setCatalogRevision(value => value + 1);
      setKind('PROP'); setManualAnchor(false); setAnchor({ x: '0.5', y: '0.5' }); setTopFile(undefined); setSideFile(undefined);
    } catch (reason) {
      setError(reason instanceof Error && reason.message === 'CONFLICT'
        ? tr('This resource already has a newer version. Reopen it in the library.', 'У ресурса уже есть новая версия. Откройте его в медиатеке снова.')
        : tr('Import failed. Check the image format, size and library quota.', 'Импорт не удался. Проверьте формат, размер изображения и лимит медиатеки.'));
    }
    finally { setBusy(false); }
  };
  return <section>
    <MediaCatalog ru={ru} changed={catalogRevision} canReplace={canReplace} select={attach} replace={replace} onError={setError}
      newVersion={item => { setVersionTarget(item); setKind(item.kind); setManualAnchor(item.anchorX !== undefined || item.anchorY !== undefined);
        setAnchor({ x: String(item.anchorX ?? .5), y: String(item.anchorY ?? .5) });
        if (importDetails.current) { importDetails.current.open = true; importDetails.current.scrollIntoView({ block: 'nearest' }); } }} />
    <h2>{tr('Project assets', 'Ресурсы проекта')}</h2>
    <div className="map-props">{doc.resources?.map(resource => <button key={resource.id} aria-pressed={active === resource.id}
      onClick={() => pick(resource)}><img alt="" src={resource.top}/><span>{mediaName(resource, ru)}</span></button>)}</div>
    {active && doc.resources?.some(r=>r.id===active) && <button disabled={doc.elements.some(e=>e.resourceId===active)}
      title={tr('Remove unused asset from this revision','Убрать неиспользуемый ресурс из текущей ревизии')} onClick={()=>remove(active)}>{tr('Remove asset','Убрать ресурс')}</button>}
    <details onToggle={event=>{ if (event.currentTarget.open) void api<{resources:Row[]}>('/api/map-studio/resources')
      .then(result=>setLibrary(result.resources.filter(r=>r.projectId!==projectId)),reason=>setError(reason.message)); }}>
      <summary>{tr('Assets from my maps','Ресурсы моих карт')}</summary>
      {library && (library.length ? <><select aria-label={tr('Source artwork','Исходный ресурс')} value={choice} onChange={event=>setChoice(event.target.value)}>
        <option value="">—</option>{library.map(r=><option key={r.projectId+'/'+r.id} value={r.projectId+'/'+r.id}>{r.projectTitle} · {r.name}</option>)}</select>
        <button disabled={busy || !choice} onClick={async ()=>{
          const row = library.find(r=>r.projectId+'/'+r.id===choice);
          if (!row) return;
          setBusy(true);setError('');
          try {
            const {resource} = await api<{resource:ImportedMapResource}>('/api/map-studio/projects/'+row.projectId+'/resources/'+row.id);
            const copy={...resource,id:crypto.randomUUID()};
            if ((doc.resources?.length ?? 0)>=48 || new Blob([JSON.stringify(pinMapDocument({...doc,resources:[...doc.resources??[],copy]}))]).size>mapLimits.documentBytes-512)
              throw new Error(tr('Project asset space is full.','В проекте закончилось место для ресурсов.'));
            add(copy);pick(copy);
          } catch(reason){setError((reason as Error).message);}finally{setBusy(false);}
        }}>{tr('Copy into map','Скопировать в карту')}</button></> : <small>{tr('No artwork in other maps.','В других картах пока нет изображений.')}</small>)}
    </details>
    <details ref={importDetails}><summary>{tr('Import artwork', 'Импорт изображения')}</summary>
      <form key={versionTarget?.assetId ?? 'new'} className="map-import-form" onSubmit={event => void importResource(event)}>
        {versionTarget && <div><strong>{tr('New version of ', 'Новая версия · ') + mediaName(versionTarget, ru)}</strong>
          <button type="button" onClick={() => { setVersionTarget(undefined); setKind('PROP'); setManualAnchor(false); }}>{tr('Cancel version upload', 'Отменить выпуск версии')}</button></div>}
        <label>{tr('Asset name', 'Название ресурса')}<input name="name" required maxLength={64} defaultValue={versionTarget?.name}/></label>
        <label>{tr('Resource type', 'Тип ресурса')}<select name="kind" disabled={Boolean(versionTarget)} value={kind} onChange={event => setKind(event.target.value as ImportedMapResource['kind'])}><option value="PROP">{tr('Object', 'Объект')}</option><option value="MATERIAL">{tr('Material', 'Материал')}</option></select></label>
        <label>{tr('Top view', 'Вид сверху')}<input name="top" required type="file" accept="image/png,image/jpeg,image/webp" onChange={e => setTopFile(e.target.files?.[0])}/></label>
        <label>{tr('Dimetric view (optional)', 'Вид под углом (по желанию)')}<input name="dimetric" type="file" accept="image/png,image/jpeg,image/webp" onChange={e => setSideFile(e.target.files?.[0])}/></label>
        {kind === 'PROP' && <label className="map-check"><input type="checkbox" checked={manualAnchor} onChange={e => setManualAnchor(e.target.checked)}/>{tr('Custom image anchor', 'Своя точка привязки')}</label>}
        {kind === 'PROP' && manualAnchor && <>
          <small>{tr('Choose the point that touches the board. Both images use the same coordinates from the top left (0–1).',
            'Отметьте точку опоры на карте. Оба изображения используют одинаковые координаты от левого верхнего угла (0–1).')}</small>
          <div className="map-coordinate-pair">{(['x', 'y'] as const).map(axis => <label key={axis}>{tr('Anchor ', 'Привязка ') + axis.toUpperCase()}
            <input type="number" step=".01" min="0" max="1" required value={anchor[axis]}
              onChange={e => setAnchor({ ...anchor, [axis]: e.target.value })}/></label>)}</div>
          {[topFile, sideFile].map((file, i) => file && <AnchorPreview key={i} file={file} label={i ? tr('Dimetric anchor', 'Опора в диметрии') : tr('Top-down anchor', 'Опора на виде сверху')}
            x={Number(anchor.x)} y={Number(anchor.y)} set={(x,y) => setAnchor({ x: String(x), y: String(y) })}/>)}
        </>}
        <label>{tr('Import category', 'Категория импорта')}<select name="category" defaultValue={versionTarget?.category ?? 'OTHER'}>
          <option value="OTHER">{tr('Other', 'Прочее')}</option><option value="FOREST">{tr('Forest', 'Лес')}</option>
          <option value="ROADS_WATER">{tr('Roads & water', 'Дороги и водоёмы')}</option><option value="VILLAGE">{tr('Village', 'Деревня')}</option>
          <option value="INTERIORS">{tr('Interiors', 'Интерьеры')}</option><option value="DUNGEON">{tr('Dungeon', 'Подземелье')}</option>
        </select></label>
        <label>{tr('Tags', 'Метки')}<input name="tags" maxLength={260} defaultValue={versionTarget?.tags?.join(', ')}/></label>
        <label>{tr('Default width', 'Исходная ширина')}<input name="width" type="number" defaultValue={versionTarget?.width ?? 72} min={1} max={4096} required/></label>
        <label>{tr('Default depth', 'Исходная глубина')}<input name="depth" type="number" defaultValue={versionTarget?.depth ?? 72} min={1} max={4096} required/></label>
        <label>{tr('Default height', 'Исходная высота')}<input name="rise" type="number" defaultValue={versionTarget?.elevation ?? 32} min={0} max={512} required/></label>
        <label>{tr('Image rights', 'Права на изображение')}<select required name="rights" defaultValue={versionTarget?.rights ?? ''}><option disabled value="">—</option>
          <option value="OWNED">{tr('My artwork', 'Моя работа')}</option><option value="AUTHORIZED">{tr('Licensed for use and export', 'Разрешено использование и экспорт')}</option></select></label>
        <button disabled={busy}>{versionTarget ? tr('Publish version', 'Выпустить версию') : tr('Add asset', 'Добавить ресурс')}</button>
      </form>
    </details>{error && <p role="alert">{error}</p>}</section>;
}
