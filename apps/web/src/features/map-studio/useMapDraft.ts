import { useCallback, useEffect, useRef, useState } from 'react';
import { mapDocumentSchema, pinMapDocument, type MapDocument, type MapProject } from '@nri/contracts/map-studio';
import { api } from '../../services/api';

export const mapLibraryPath = '/api/map-studio/projects';
type History = { past: MapDocument[]; document: MapDocument; future: MapDocument[] };
type SaveState = 'saved' | 'unsaved' | 'saving' | 'conflict' | 'error';

function cachedDraft(key: string) {
  try {
    const data: unknown = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (!data || typeof data !== 'object' || !('revision' in data) || typeof data.revision !== 'number' || !('document' in data)) return null;
    const result = mapDocumentSchema.safeParse(data.document);
    return result.success ? { revision: data.revision, document: result.data } : null;
  } catch { return null; }
}

export function useMapDraft(ownerId: string, project: MapProject) {
  const key = 'everdoor.map-draft.' + ownerId + '.' + project.id;
  const [backup] = useState(() => cachedDraft(key));
  const [saved, setSaved] = useState(project.document);
  const [revision, setRevision] = useState(project.revision);
  const [history, setHistory] = useState<History>(() => ({ past: [], document: backup?.document ?? project.document, future: [] }));
  const [state, setState] = useState<SaveState>(backup ? backup.revision === project.revision ? 'unsaved' : 'conflict' : 'saved');
  const pending = useRef(false);
  const { document } = history;
  const changed = document !== saved;

  const commit = useCallback((update: MapDocument | ((draft: MapDocument) => MapDocument), restoreRevision = false) => {
    setHistory(current => {
      const next = typeof update === 'function' ? update(current.document) : update;
      if (next === current.document) return current;
      const frozen = current.document.elements.filter(e=>e.locked);
      if (!restoreRevision && frozen.length) {
        const elements = new Map(next.elements.map(e=>[e.id,e]));
        const touchesLocked = frozen.some(previous => {
          const candidate = elements.get(previous.id);
          if (candidate === previous) return false;
          return !candidate || JSON.stringify({...candidate,locked:true}) !== JSON.stringify({...previous,locked:true});
        });
        if (touchesLocked) return current;
      }
      if (!mapDocumentSchema.safeParse(next).success) return current;
      return { past: [...current.past.slice(-24), current.document], document: next, future: [] };
    });
    setState(current => current === 'conflict' ? current : 'unsaved');
  }, []);

  const undo = useCallback(() => setHistory(current => {
    const next = current.past.at(-1);
    return next ? { past: current.past.slice(0, -1), document: next, future: [current.document, ...current.future] } : current;
  }), []);
  const redo = useCallback(() => setHistory(current => {
    const next = current.future[0];
    return next ? { past: [...current.past, current.document], document: next, future: current.future.slice(1) } : current;
  }), []);

  const save = useCallback(async () => {
    if (pending.current || state === 'conflict') return null;
    if (!changed) return revision;
    pending.current = true;
    setState('saving');
    try {
      const { project: updated } = await api<{ project: MapProject }>(mapLibraryPath + '/' + project.id, {
        method: 'PUT', body: JSON.stringify({ revision, document: pinMapDocument(document) }),
      });
      setRevision(updated.revision);
      setSaved(updated.document);
      setHistory(current => current.document === document ? { ...current, document: updated.document } : current);
      setState('saved');
      return updated.revision;
    } catch (error) {
      setState(error instanceof Error && error.message === 'CONFLICT' ? 'conflict' : 'error');
      return null;
    } finally { pending.current = false; }
  }, [changed, document, project.id, revision, state]);

  useEffect(() => {
    try {
      if (changed) sessionStorage.setItem(key, JSON.stringify({ revision: state === 'conflict' ? backup?.revision ?? revision : revision, document }));
      else sessionStorage.removeItem(key);
    } catch { /* The in-memory draft can still be saved or exported. */ }
    if (!changed || state === 'conflict' || state === 'error') return;
    const timer = window.setTimeout(() => void save(), 1800);
    return () => window.clearTimeout(timer);
  }, [backup?.revision, changed, document, key, revision, save, state]);

  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [changed]);

  return { document, revision, changed, state: changed && state === 'saved' ? 'unsaved' as const : !changed && state === 'unsaved' ? 'saved' as const : state,
    commit, save, undo, redo, canUndo: history.past.length > 0, canRedo: history.future.length > 0 };
}
