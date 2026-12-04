import { cosmeticSceneChanges } from '@nri/contracts/map-scene-changes';
import { useEffect, useState } from 'react';
import { type MapDocument } from '@nri/contracts/map-studio';
import { api } from '../../services/api';
import { mapLibraryPath } from './useMapDraft';

type Row = { sceneId: string; title: string; revision: number; active: boolean; published: boolean; version: number };
export function PublicationComparison({ project, document, revision, dirty, ru, refresh }: {
  project: string; document: MapDocument; revision: number; dirty: boolean; ru: boolean; refresh: string;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [scene, setScene] = useState('');
  const [before, setBefore] = useState<MapDocument>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const base = mapLibraryPath + '/' + project;
  const row = rows.find(v => v.sceneId === scene);
  const t = (en: string, local: string) => ru ? local : en;
  useEffect(() => {
    let current = true;
    void api<{rows: Row[]}>(base + '/publications').then(result => { if (current) setRows(result.rows); },
      reason => { if (current) setError(reason.message); });
    return () => { current = false; };
  }, [base, refresh]);
  useEffect(() => {
    let current = true;
    setBefore(undefined);
    if (row) void api<{document: MapDocument}>(base + '/revisions/' + row.revision).then(result => { if (current) setBefore(result.document); },
      reason => { if (current) setError(reason.message); });
    return () => { current = false; };
  }, [row, base]);
  const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const old = new Map(before?.elements.map(e => [e.id,e]));
  const next = new Map(document.elements.map(e => [e.id,e]));
  const compatible = before ? cosmeticSceneChanges(before, document) : null;
  const canUpdate = row && before && compatible !== null && row.title === before.title && !row.active && !row.published && row.revision !== revision && !dirty;
  let moved = 0, resized = 0, finishes = 0, replaced = 0, barriers = 0;
  for (const [id, e] of next) {
    const prior = old.get(id);
    if (!prior || equal(e, prior)) continue;
    if (e.kind === 'PROP' && prior.kind === 'PROP') {
      if (!equal(e.at,prior.at)) moved++;
      if (e.width!==prior.width || e.depth!==prior.depth || e.elevation!==prior.elevation) resized++;
      if (e.finish!==prior.finish || e.resourceId!==prior.resourceId) finishes++;
      if (e.asset!==prior.asset) replaced++;
    } else if (e.kind==='BARRIER') barriers++;
    else if ('points' in e && prior && 'points' in prior && !equal(e.points,prior.points)) moved++;
  }
  async function apply() {
    if (!row || !canUpdate) return;
    setBusy(true); setError('');
    try {
      await api(base + '/publications/' + row.sceneId, { method: 'PUT', body: JSON.stringify({from:row.revision,to:revision,version:row.version}) });
      setRows((await api<{rows:Row[]}>(base + '/publications')).rows);
    } catch (reason) { setError((reason as Error).message); } finally { setBusy(false); }
  }
  if (!rows.length && !error) return null;
  return <section><h3>{t('Published copies', 'Опубликованные экземпляры')}</h3>
    <select aria-label={t('Compare scene', 'Сравнить сцену')} value={scene} onChange={event => setScene(event.target.value)}><option value="">—</option>
      {rows.map(v => <option key={v.sceneId} value={v.sceneId}>{v.title} · r{v.revision} · {v.sceneId.slice(0,8)}</option>)}</select>
    {row && before && <><p>r{row.revision} → r{revision} · {t('Added', 'Добавлено')} {[...next.keys()].filter(k => !old.has(k)).length}
      {' · '}{t('Changed', 'Изменено')} {[...next].filter(([k,e]) => old.has(k) && !equal(e,old.get(k))).length}
      {' · '}{t('Removed', 'Удалено')} {[...old.keys()].filter(k => !next.has(k)).length}</p>
      {row.revision !== revision && <ul>
        {[[moved,t('Moved','Перемещение')],[resized,t('Resized','Размеры')],[finishes,t('Materials','Материалы')],
          [replaced,t('Replaced','Замены объектов')],[barriers,t('Walls and openings','Стены и проёмы')]].map(([n,label]) =>
          Number(n)>0 && <li key={label}>{label} · {n}</li>)}
        {!equal(before.lighting, document.lighting) && <li>{t('Lighting changed','Изменилось освещение')}</li>}
        {(before.width!==document.width || before.height!==document.height) && <li>{t('Map dimensions changed','Изменились размеры карты')}</li>}
      </ul>}
      {row.revision !== revision && <p>{canUpdate ? t('Apply the previewed title and appearance changes to this draft.', 'Будут применены показанные изменения названия и оформления черновика.') :
        t('Save your edits and publish an independent scene for visual, gameplay or live-scene changes.', 'Сохраните правки и создайте отдельную сцену для изменений карты или игровой сессии.')}</p>}
      {canUpdate && <button onClick={() => void apply()} disabled={busy}>{t('Apply to draft', 'Применить к черновику')}</button>}</>}
    {error && <p role="alert">{error}</p>}</section>;
}
