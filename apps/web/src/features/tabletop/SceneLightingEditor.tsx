import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { normalizeScenePoint, type SceneLighting, type SceneLightingView, type ScenePoint } from '@nri/contracts/geometry';
import { api } from '../../services/api';

type Light = SceneLighting['lights'][number];

export function SceneLightingEditor({ sceneId, width, height, connected, placing, onPlace, onCancelPlacement }: {
  sceneId: string; width: number; height: number; connected: boolean;
  placing: boolean; onPlace: (apply: (point: ScenePoint) => void) => void; onCancelPlacement: () => void;
}) {
  const { t } = useTranslation();
  const [snapshot, setSnapshot] = useState<SceneLightingView | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [removed, setRemoved] = useState<{ light: Light; index: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [reload, setReload] = useState(0);
  const path = `/api/scenes/${sceneId}/lighting`;
  useEffect(() => {
    if (!connected) return;
    let active = true;
    void api<SceneLightingView>(path).then((view) => {
      if (active) setSnapshot(view);
    }).catch((cause: Error) => {
      if (active) setStatus(cause.message);
    });
    return () => { active = false; };
  }, [path, connected, reload]);

  const selected = snapshot?.lighting.lights.find(({ id }) => id === selectedId);
  function change(mutate: (lighting: SceneLighting) => SceneLighting) {
    setSnapshot((current) => current && ({ ...current, lighting: mutate(current.lighting) }));
    setStatus('');
  }
  function update(patch: Partial<Light>) {
    change((lighting) => ({ ...lighting,
      lights: lighting.lights.map((light) => light.id === selectedId ? { ...light, ...patch } : light),
    }));
  }
  function remove(light: Light) {
    if (!snapshot) return;
    setRemoved({ light, index: snapshot.lighting.lights.indexOf(light) });
    change((lighting) => ({ ...lighting, lights: lighting.lights.filter(({ id }) => id !== light.id) }));
    setSelectedId('');
  }
  function restore() {
    if (!removed) return;
    change((lighting) => ({ ...lighting,
      lights: [...lighting.lights.slice(0, removed.index), removed.light, ...lighting.lights.slice(removed.index)],
    }));
    setSelectedId(removed.light.id);
    setRemoved(null);
  }
  function add() {
    const id = crypto.randomUUID();
    change((lighting) => ({ ...lighting, lights: [...lighting.lights, {
      id, position: { x: Math.floor(width / 2), y: Math.floor(height / 2) }, radius: 256, intensity: 1, tint: '#ffc47c',
    }] }));
    setSelectedId(id);
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!snapshot || busy || !connected) return;
    setBusy(true);
    setStatus('');
    try {
      setSnapshot(await api<SceneLightingView>(path, { method: 'PUT',
        body: JSON.stringify({ lighting: snapshot.lighting, expectedRevision: snapshot.revision }),
      }));
      setStatus('saved');
    } catch (cause) {
      const code = (cause as Error).message;
      setStatus(code === 'CONFLICT' ? 'conflict' : code);
    } finally { setBusy(false); }
  }

  return <details className="geometry-lighting">
    <summary>{t('geometryLighting')}</summary>
    {!snapshot && <small role="status">{status || t('loading')}</small>}
    {snapshot && <form onSubmit={save} className="geometry-properties">
      <label>{t('lightingAmbient')} <select value={snapshot.lighting.ambient} disabled={busy || !connected}
        onChange={(event) => change((lighting) => ({ ...lighting, ambient: event.target.value === 'NIGHT' ? 'NIGHT' : 'DAY' }))}>
        <option value="DAY">{t('lightingDay')}</option>
        <option value="NIGHT">{t('lightingNight')}</option>
      </select></label>
      <label>{t('lightingSource')} <select value={selected?.id ?? ''} disabled={busy || !connected || placing} onChange={(event) => setSelectedId(event.target.value)}>
        <option value="">{t('lightingNoSource')}</option>
        {snapshot.lighting.lights.map((light, index) => <option value={light.id} key={light.id}>{t('lightingSourceNumber', { number: index + 1 })}</option>)}
      </select></label>
      <button type="button" className="quiet-button" disabled={busy || !connected || placing || snapshot.lighting.lights.length >= 16} onClick={add}>{t('lightingAdd')}</button>
      {selected && <>
        {placing ? <>
          <small role="status">{t('lightingPlaceHint')}</small>
          <button type="button" className="quiet-button" onClick={onCancelPlacement}>{t('cancel')}</button>
        </> : <button type="button" className="quiet-button" disabled={busy || !connected}
          onClick={() => onPlace((point) => update({ position: normalizeScenePoint(point) }))}>{t('lightingPlace')}</button>}
        <label>X <input type="number" min={0} max={width} step={0.001} value={selected.position.x} required disabled={busy || !connected}
          onChange={(event) => update({ position: { ...selected.position, x: Number(event.target.value) } })} /></label>
        <label>Y <input type="number" min={0} max={height} step={0.001} value={selected.position.y} required disabled={busy || !connected}
          onChange={(event) => update({ position: { ...selected.position, y: Number(event.target.value) } })} /></label>
        <label>{t('lightingRadius')} <input type="number" min={16} max={2048} value={selected.radius} required disabled={busy || !connected}
          onChange={(event) => update({ radius: Number(event.target.value) })} /></label>
        <label>{t('lightingIntensity')} <input type="range" min={0.1} max={1} step={0.05} value={selected.intensity} disabled={busy || !connected}
          onChange={(event) => update({ intensity: Number(event.target.value) })} /></label>
        <label>{t('tokenColor')} <input type="color" value={selected.tint} disabled={busy || !connected}
          onChange={(event) => update({ tint: event.target.value })} /></label>
        <button type="button" className="quiet-button" disabled={busy || !connected || placing} onClick={() => remove(selected)}>{t('lightingRemove')}</button>
      </>}
      {removed && <button type="button" className="quiet-button" disabled={busy || !connected || placing || snapshot.lighting.lights.length >= 16 || status === 'conflict'}
        onClick={restore}>{t('lightingRestore')}</button>}
      <button type="submit" className="button secondary" disabled={busy || !connected || placing || status === 'conflict'}>{t('lightingSave')}</button>
      {status && <small role="status">{t(`lightingStatus_${status}`, { defaultValue: status })}</small>}
      {status === 'conflict' && <button type="button" className="quiet-button" onClick={() => {
        onCancelPlacement();
        setRemoved(null);
        setStatus('');
        setSnapshot(null);
        setReload((count) => count + 1);
      }}>{t('lightingReload')}</button>}
    </form>}
  </details>;
}
