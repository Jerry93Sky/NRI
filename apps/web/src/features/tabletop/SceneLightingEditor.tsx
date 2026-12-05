import { useTranslation } from 'react-i18next';
import type { SceneLight } from '@nri/contracts/geometry';
import type { LightingCanvasControls, useSceneGeometry } from './useSceneGeometry';

const numeric = (value: number) => Number.isFinite(value) ? value : '';

export function SceneLightingEditor({ editor, width, height, placement, onPlace }: {
  editor: ReturnType<typeof useSceneGeometry>;
  width: number;
  height: number;
  placement: LightingCanvasControls['placement'];
  onPlace: (placement: LightingCanvasControls['placement']) => void;
}) {
  const { t } = useTranslation();
  const { lighting, selectedLightId, lightEditable } = editor;
  if (!lighting) return null;
  const selected = lighting.lights.find(({ id }) => id === selectedLightId);
  const full = lighting.lights.length >= 16;
  const locked = !lightEditable || placement !== null;
  const update = (patch: Partial<SceneLight>) => { if (selected) editor.editLight(selected.id, patch); };
  function duplicate(light: SceneLight) {
    const id = crypto.randomUUID();
    const step = (value: number, limit: number) => value + 24 <= limit ? value + 24 : Math.max(0, value - 24);
    const position = { x: step(light.position.x, width), y: step(light.position.y, height) };
    editor.changeLighting(value => ({ ...value, lights: [...value.lights, { ...light, id, position }] }));
    editor.setSelectedLightId(id);
  }
  return <form className="geometry-lighting geometry-properties" onSubmit={(event) => {
    event.preventDefault();
    editor.saveLighting();
  }}>
    <strong>{t('geometryLighting')}</strong>
    <label>{t('lightingAmbient')} <select value={lighting.ambient} disabled={locked}
      onChange={(event) => editor.changeLighting(value => ({ ...value, ambient: event.target.value === 'NIGHT' ? 'NIGHT' : 'DAY' }))}>
      <option value="DAY">{t('lightingDay')}</option>
      <option value="NIGHT">{t('lightingNight')}</option>
    </select></label>
    <label>{t('lightingSource')} <select value={selected?.id ?? ''} disabled={locked}
      onChange={(event) => editor.setSelectedLightId(event.target.value)}>
      <option value="">{t('lightingNoSource')}</option>
      {lighting.lights.map((light, index) => <option value={light.id} key={light.id}>
        {t('lightingSourceNumber', { number: index + 1 })}
      </option>)}
    </select></label>
    {placement ? <>
      <small aria-live="polite">{t('lightingPlaceHint')}</small>
      <button type="button" className="quiet-button" onClick={() => onPlace(null)}>{t('cancel')}</button>
    </> : <button type="button" className="quiet-button" disabled={locked || full} onClick={() => onPlace('new')}>{t('lightingAdd')}</button>}
    {selected && <>
      <label><input type="checkbox" checked={selected.enabled !== false} disabled={locked}
        onChange={(event) => update({ enabled: event.target.checked })} />{t('lightingEnabled')}</label>
      <label>{t('tokenColor')} <input type="color" value={selected.tint} disabled={locked}
        onChange={(event) => update({ tint: event.target.value })} /></label>
      <label>{t('lightingIntensity')} <input type="range" min={0.1} max={1} step={0.05} value={selected.intensity}
        disabled={locked} onChange={(event) => update({ intensity: Number(event.target.value) })} /></label>
      <label>{t('lightingRadius')} <input type="number" min={16} max={2048} value={numeric(selected.radius)} required disabled={locked}
        onChange={(event) => update({ radius: event.target.valueAsNumber })} /></label>
      <button type="button" className="quiet-button" disabled={locked} onClick={() => onPlace('move')}>{t('lightingPlace')}</button>
      <button type="button" className="quiet-button" disabled={locked || full} onClick={() => duplicate(selected)}>{t('lightingDuplicate')}</button>
      <button type="button" className="quiet-button" disabled={locked} onClick={() => editor.changeLighting(value => ({
        ...value, lights: value.lights.filter(({ id }) => id !== selected.id),
      }))}>{t('lightingRemove')}</button>
      <details>
        <summary>{t('lightingCoordinates')}</summary>
        <label>X <input type="number" min={0} max={width} step={0.001} value={numeric(selected.position.x)} required disabled={locked}
          onChange={(event) => update({ position: { ...selected.position, x: event.target.valueAsNumber } })} /></label>
        <label>Y <input type="number" min={0} max={height} step={0.001} value={numeric(selected.position.y)} required disabled={locked}
          onChange={(event) => update({ position: { ...selected.position, y: event.target.valueAsNumber } })} /></label>
      </details>
    </>}
    {editor.lightConflict && <small role="status">{t('lightingStatus_conflict')}</small>}
    {editor.lightingSaved && <small role="status">{t('lightingStatus_saved')}</small>}
    <div className="lighting-actions">
      <button type="submit" className="button secondary" disabled={locked || !editor.lightingChanged}>{t('lightingSave')}</button>
      {editor.lightingChanged && !editor.saving && !editor.retry && <button type="button" className="quiet-button"
        onClick={() => { onPlace(null); editor.discardLighting(); }}>{t('lightingDiscard')}</button>}
    </div>
  </form>;
}
