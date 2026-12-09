import { useTranslation } from 'react-i18next';
import type { PublicToken } from '@nri/contracts';
import { sceneAmbientSchema, type SceneLight } from '@nri/contracts/geometry';
import type { LightingCanvasControls, useSceneGeometry } from './useSceneGeometry';
import { SceneVisionFields } from './SceneVisionFields';
import { SceneVisionCanvasFields, type useVisionCanvasTools } from './SceneVisionCanvasFields';

const numeric = (value: number) => Number.isFinite(value) ? value : '';

export function SceneLightingEditor({ editor, width, height, tokens, placement, onPlace, areaTools }: {
  editor: ReturnType<typeof useSceneGeometry>;
  width: number;
  height: number;
  tokens?: readonly PublicToken[];
  placement: LightingCanvasControls['placement'];
  onPlace: (placement: LightingCanvasControls['placement']) => void;
  areaTools: ReturnType<typeof useVisionCanvasTools>;
}) {
  const { t, i18n } = useTranslation();
  const tr = (en: string, ru: string) => i18n.language.startsWith('ru') ? ru : en;
  const { lighting, selectedLightId, lightEditable } = editor;
  if (!lighting) return null;
  const selected = lighting.lights.find(({ id }) => id === selectedLightId);
  const full = lighting.lights.length >= 16;
  const locked = !lightEditable || placement !== null || areaTools.operation !== null;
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
      onChange={(event) => {
        const ambient = sceneAmbientSchema.parse(event.target.value);
        editor.changeLighting(value => ({ ...value, ambient, ambientLevel: undefined }));
      }}>
      <option value="DAY">{t('lightingDay')}</option>
      <option value="TWILIGHT">{tr('Twilight', 'Сумерки')}</option>
      <option value="NIGHT">{t('lightingNight')}</option>
    </select></label>
    <label>{tr('Ambient brightness', 'Яркость окружения')} <input type="number" min={0} max={1} step={0.05} disabled={locked}
      value={lighting.ambientLevel ?? ''} placeholder={tr('Preset', 'По режиму')}
      onChange={(event) => {
        const ambientLevel = event.currentTarget.value === '' ? undefined : event.currentTarget.valueAsNumber;
        if (ambientLevel === undefined || (Number.isFinite(ambientLevel) && ambientLevel >= 0 && ambientLevel <= 1))
          editor.changeLighting(value => ({ ...value, ambientLevel }));
      }} /></label>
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
        onChange={(event) => {
          const radius = event.target.valueAsNumber;
          update({ radius, ...(selected.brightRadius !== undefined && { brightRadius: Math.min(radius, selected.brightRadius) }) });
        }} /></label>
      <label>{tr('Bright radius', 'Радиус яркого света')} <input type="number" min={0} max={selected.radius}
        value={selected.brightRadius ?? Math.floor(selected.radius / 2)} disabled={locked}
        onChange={(event) => {
          const brightRadius = event.currentTarget.valueAsNumber;
          if (Number.isInteger(brightRadius) && brightRadius >= 0 && brightRadius <= selected.radius) update({ brightRadius });
        }} /></label>
      <label>{tr('Attach to token', 'Привязать к токену')} <select aria-label={tr('Attach to token', 'Привязать к токену')}
        value={selected.tokenId ?? ''} disabled={locked}
        onChange={(event) => update({ tokenId: event.currentTarget.value || undefined })}>
        <option value="">{tr('Fixed source', 'На карте')}</option>
        {selected.tokenId && !tokens?.some(({ id }) => id === selected.tokenId) &&
          <option value={selected.tokenId}>{tr('Token unavailable', 'Токен недоступен')}</option>}
        {tokens?.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
      </select></label>
      <label><input type="checkbox" checked={!!selected.cone} disabled={locked}
        onChange={(event) => update({ cone: event.currentTarget.checked ? { heading: 0, spread: 60 } : undefined })}
        />{tr('Directional light', 'Направленный свет')}</label>
      {selected.cone && <>
        <label>{tr('Direction (degrees)', 'Направление в градусах')} <input type="number" min={0} max={359} disabled={locked}
          value={selected.cone.heading} onChange={(event) => {
            const heading = event.currentTarget.valueAsNumber;
            if (Number.isFinite(heading) && heading >= 0 && heading < 360) update({ cone: { ...selected.cone!, heading } });
          }}/></label>
        <label>{tr('Beam width (degrees)', 'Ширина луча в градусах')} <input type="number" min={5} max={180} disabled={locked}
          value={selected.cone.spread} onChange={(event) => {
            const spread = event.currentTarget.valueAsNumber;
            if (Number.isFinite(spread) && spread >= 5 && spread <= 180) update({ cone: { ...selected.cone!, spread } });
          }}/></label>
      </>}
      <button type="button" className="quiet-button" disabled={locked || !!selected.tokenId} onClick={() => onPlace('move')}>{t('lightingPlace')}</button>
      <button type="button" className="quiet-button" disabled={locked || full} onClick={() => duplicate(selected)}>{t('lightingDuplicate')}</button>
      <button type="button" className="quiet-button" disabled={locked} onClick={() => editor.changeLighting(value => ({
        ...value, lights: value.lights.filter(({ id }) => id !== selected.id),
      }))}>{t('lightingRemove')}</button>
      <details>
        <summary>{t('lightingCoordinates')}</summary>
        <label>X <input type="number" min={0} max={width} step={0.001} value={numeric(selected.position.x)} required disabled={locked || !!selected.tokenId}
          onChange={(event) => update({ position: { ...selected.position, x: event.target.valueAsNumber } })} /></label>
        <label>Y <input type="number" min={0} max={height} step={0.001} value={numeric(selected.position.y)} required disabled={locked || !!selected.tokenId}
          onChange={(event) => update({ position: { ...selected.position, y: event.target.valueAsNumber } })} /></label>
      </details>
    </>}
    <SceneVisionCanvasFields tools={areaTools} lights={lighting.lights.length} locked={!lightEditable || placement !== null} tr={tr} />
    <SceneVisionFields vision={lighting.vision} linkedSight={editor.linkedSight} tokens={tokens ?? []} obstacles={editor.canvas?.obstacles ?? []} width={width} height={height}
      locked={locked} tr={tr} change={(mutate) => editor.changeLighting(value => ({ ...value, vision: mutate(value.vision ?? { enabled: false }) }))}/>
    {editor.lightConflict && <small role="status">{t('lightingStatus_conflict')}</small>}
    {editor.lightingSaved && <small role="status">{t('lightingStatus_saved')}</small>}
    <div className="lighting-actions">
      <button type="submit" className="button secondary" disabled={locked || !editor.lightingChanged}>{t('lightingSave')}</button>
      {editor.lightingChanged && !editor.saving && !editor.retry && <button type="button" className="quiet-button"
        onClick={() => { onPlace(null); areaTools.cancel(); editor.discardLighting(); }}>{t('lightingDiscard')}</button>}
    </div>
  </form>;
}
