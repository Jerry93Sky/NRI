import { useEffect, useRef, useState } from 'react';
import type { MapDocument, MapProject, MapProjectRow } from '@nri/contracts/map-studio';
import { api } from '../../services/api';
import { mapLibraryPath } from './useMapDraft';
import { captureSelection, makePrefab, type MapClipboard } from './mapClipboard';

type Props = { ownerId: string; projectId: string; doc: MapDocument; selected: ReadonlySet<string>; placing: boolean;
  place: (c: MapClipboard) => void; edit: (id: string) => void; tr: (en: string, ru: string) => string };

export function PrefabShelf({ ownerId, projectId, doc, selected, placing, place, edit, tr }: Props) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<MapProjectRow[]>([]);
  const savedWhileLoading = useRef<MapProjectRow[] | null>(null);
  const [current, setCurrent] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!open) return;
    // A successful POST can arrive before this older library snapshot.
    const additions: MapProjectRow[] = [];
    savedWhileLoading.current = additions;
    let active = true;
    void api<{ projects: MapProjectRow[] }>(mapLibraryPath).then(({ projects }) => {
      if (!active) return;
      savedWhileLoading.current = null;
      const available = [...additions, ...projects.filter(p =>
        !p.archivedAt && p.library?.prefab && !additions.some(saved => saved.id === p.id))];
      setRows(available);
      setCurrent(id => available.some(p => p.id === id) ? id : available[0]?.id ?? '');
    }, e => {
      if (!active) return;
      savedWhileLoading.current = null;
      setMessage(e.message);
    });
    return () => { active = false; savedWhileLoading.current = null; };
  }, [open]);
  async function create() {
    const title = name.trim();
    if (!title || !selected.size || busy) return;
    const result = makePrefab(title, doc, captureSelection(ownerId, doc, selected));
    if ('error' in result) { setMessage(tr('Choose editable elements that fit in a project.', 'Выберите доступные для редактирования элементы, помещающиеся в проект.')); return; }
    setBusy(true); setMessage('');
    try {
      const { project } = await api<{ project: MapProject }>(mapLibraryPath, { method: 'POST', body: JSON.stringify(result.document) });
      const row = { ...project, library: project.document.library };
      savedWhileLoading.current?.unshift(row);
      setRows(rs => [row, ...rs.filter(p => p.id !== project.id)]);
      setCurrent(project.id); setName(''); setMessage(tr('Prefab saved', 'Заготовка сохранена'));
    } catch (e) { setMessage((e as Error).message); } finally { setBusy(false); }
  }
  async function load() {
    if (!current || busy) return;
    setBusy(true); setMessage('');
    try {
      const { project } = await api<{ project: MapProject }>(mapLibraryPath + '/' + current);
      if (project.archivedAt || !project.document.library?.prefab) throw new Error(tr('This prefab is unavailable.', 'Заготовка недоступна.'));
      place(captureSelection(ownerId, project.document));
    } catch (e) { setMessage((e as Error).message); } finally { setBusy(false); }
  }
  return <details onToggle={e => setOpen(e.currentTarget.open)}><summary>{tr('Personal prefabs', 'Личные заготовки')}</summary>
    {open && <>
      <form onSubmit={e => { e.preventDefault(); void create(); }}>
        <label>{tr('Prefab name', 'Название заготовки')}<input maxLength={80} value={name} onChange={e => setName(e.target.value)} /></label>
        <button disabled={busy || !selected.size || !name.trim()}>{tr('Save selection as prefab', 'Сохранить выделение как заготовку')}</button>
      </form>
      {rows.length > 0 && <>
        <label>{tr('Saved prefab', 'Сохранённая заготовка')}<select aria-label={tr('Saved prefab', 'Сохранённая заготовка')}
          value={current} onChange={e => setCurrent(e.target.value)}>{rows.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
        <div className="map-actions"><button disabled={busy || !current} onClick={() => void load()}>{tr('Place prefab', 'Разместить заготовку')}</button>
          <button disabled={busy || !current || current === projectId} onClick={() => edit(current)}>{tr('Edit source', 'Редактировать оригинал')}</button></div>
      </>}
      {placing && <p>{tr('Click the map to place a copy.', 'Щёлкните на карте, чтобы поставить копию.')}</p>}
      {message && <small role="status">{message}</small>}
    </>}
  </details>;
}
