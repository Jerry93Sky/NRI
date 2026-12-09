import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { SceneObstacle } from '@nri/contracts/geometry';
import type { useSceneGeometry } from '../features/tabletop/useSceneGeometry';
import { api } from '../services/api';

export function GeometryEditor({ editor, onOpen, onResetFog, lighting, sceneId, onEditMap }: {
  editor: ReturnType<typeof useSceneGeometry>; onOpen: () => void; onResetFog: () => void; lighting?: ReactNode;
  sceneId: string; onEditMap: (projectId: string) => void;
}) {
  const { t } = useTranslation();
  const { mode, selected, editable, loading, saving } = editor;
  const [detailsOpen, setDetailsOpen] = useState(true);
  const needsAttention = Boolean(editor.group || editor.error || editor.retry);
  const showDetails = detailsOpen || needsAttention;
  return <div className="geometry-tools">
    <button type="button" className="quiet-button" aria-pressed={Boolean(mode)} onClick={() => mode ? editor.setMode(null) : onOpen()}>
      {t('geometryEditor')}
    </button>
    {mode && <div className="geometry-editor" aria-label={t('geometryEditor')}>
      <div className="geometry-actions" role="group" aria-label={t('geometryTools')}>
        {(['select', 'WALL', 'DOOR', 'WINDOW'] as const).map((tool) =>
          <button key={tool} type="button" className="quiet-button" aria-pressed={mode === tool}
            onClick={() => editor.setMode(tool)}>
            <span className="geometry-tool-icon" aria-hidden="true" data-tool={tool}>{tool === 'select' ? '⌖' : tool === 'WALL' ? '━' : tool === 'DOOR' ? '◩' : '▥'}</span>
            {t(`geometryTool_${tool}`)}
          </button>)}
      </div>
      <div className="geometry-side-actions">
      <button type="button" className="quiet-button" aria-label={t('geometryDetails')} title={t('geometryDetails')}
        aria-expanded={showDetails} aria-controls="geometry-obstacle-details" disabled={needsAttention}
        onClick={() => setDetailsOpen((open) => !open)}><span aria-hidden="true">☷</span></button>
      <details className="geometry-settings">
        <summary>{t('geometrySceneSettings')}</summary>
        <div className="geometry-settings-body">
          <div className="geometry-properties">
            <label><input type="checkbox" checked={editor.movementPolicy ?? false} disabled={!editable}
              onChange={(event) => editor.setMovementPolicy(event.target.checked)} />{t('geometryMovementPolicy')}</label>
            <label><input type="checkbox" checked={editor.visibilityPolicy?.enabled ?? false} disabled={!editable}
              onChange={(event) => editor.setVisibilityPolicy(event.target.checked, editor.visibilityPolicy?.backgroundMapPublic ?? false)} />{t('geometryVisibilityPolicy')}</label>
            <label><input type="checkbox" checked={editor.visibilityPolicy?.backgroundMapPublic ?? false} disabled={!editable}
              onChange={(event) => editor.setVisibilityPolicy(editor.visibilityPolicy?.enabled ?? false, event.target.checked)} />{t('geometryBackgroundMapPublic')}</label>
            {editor.visibilityPolicy?.enabled && <button type="button" className="quiet-button" disabled={!editable} onClick={onResetFog}>{t('fogReset')}</button>}
            <button type="button" className="quiet-button" onClick={(event) => {
              const settings = event.currentTarget.closest('details');
              if (settings) settings.open = false;
              setDetailsOpen(true);
              editor.setMode('LIGHT');
            }}>{t('geometryLighting')}</button>
          </div>
        </div>
      </details>
      </div>
      <div className="geometry-tool-details" id="geometry-obstacle-details" hidden={!showDetails}>
      {mode === 'LIGHT' ? lighting : editor.group ? <div className="geometry-properties geometry-group-confirm" role="group" aria-label={t('geometryGroupPreview')}>
        <strong>{t('geometryGroupPreview')}</strong>
        <small>{t(editor.canConfirmGroup ? 'geometryGroupPending' : 'geometryError_CONFLICT')}</small>
        <button type="button" className="quiet-button" disabled={!editor.canConfirmGroup} onClick={editor.confirmGroup}>{t('geometryGroupConfirm')}</button>
        <button type="button" className="quiet-button" onClick={editor.cancelGroup}>{t('geometryGroupCancel')}</button>
      </div> : selected ? <div className="geometry-properties geometry-selection" role="group" aria-label={t('geometrySelected')}>
        <strong data-kind={selected.kind}>{t(`geometryKind_${selected.kind}`)}</strong>
        {selected.kind === 'WALL' && mode === 'select' && <small>{t('geometryGroupHint')}</small>}
        {selected.kind === 'DOOR' && <label>{t('geometryDoorState')} <select disabled={!editable} value={selected.doorState ?? ''}
          onChange={(event) => editor.update(selected, { doorState: event.target.value as SceneObstacle['doorState'] })}>
          {(['OPEN', 'CLOSED', 'LOCKED'] as const).map((value) => <option value={value} key={value}>{t(`geometryDoor_${value}`)}</option>)}
        </select></label>}
        <label><input type="checkbox" checked={selected.visibility === 'SECRET'} disabled={!editable}
          onChange={(event) => editor.update(selected, { visibility: event.target.checked ? 'SECRET' : 'STANDARD' })} />{t('geometrySecret')}</label>
        <label><input type="checkbox" checked={selected.blocksMovement} disabled={!editable}
          onChange={(event) => editor.update(selected, { blocksMovement: event.target.checked })} />{t('geometryBlocksMovement')}</label>
        <label><input type="checkbox" checked={selected.blocksVision} disabled={!editable}
          onChange={(event) => editor.update(selected, { blocksVision: event.target.checked })} />{t('geometryBlocksVision')}</label>
        <button type="button" className="quiet-button" disabled={!editable} onClick={() => editor.remove(selected)}>{t(selected.kind === 'WALL' ? 'geometryDelete' : 'geometryLeaveGap')}</button>
        {selected.kind !== 'WALL' && <button type="button" className="quiet-button" disabled={!editable}
          onClick={() => editor.update(selected, { kind: 'WALL', doorState: null })}>{t('geometryFillGap')}</button>}
      </div> : <div>
        <p className="geometry-hint">{t(mode === 'select' ? 'geometrySelectHint' : mode === 'WALL' ? 'geometryDrawHint' : 'geometryOpeningHint')}</p>
        {(mode === 'DOOR' || mode === 'WINDOW') && <p className="geometry-hint">{t('geometryFreeOpeningHint')}</p>}
      </div>}
      {mode !== 'LIGHT' && <MapSource key={sceneId} sceneId={sceneId} onEditMap={onEditMap} />}
      {editor.historyStale && <small>{t('geometryHistoryStale')}</small>}
      {(loading || saving) && <small role="status">{t(loading ? 'loading' : 'geometrySaving')}</small>}
      {editor.error && <small role="status">{t(`geometryError_${editor.error}`, { defaultValue: editor.error })}</small>}
      {editor.retry && <button type="button" className="quiet-button" onClick={editor.retry}>{t('geometryRetry')}</button>}
      {editor.error && !editor.retry && !editor.editable && <button type="button" className="quiet-button"
        onClick={editor.retrySnapshot}>{t('geometryReload')}</button>}
      </div>
    </div>}
  </div>;
}

function MapSource({ sceneId, onEditMap }: { sceneId: string; onEditMap: (projectId: string) => void }) {
  const { t } = useTranslation();
  const [source, setSource] = useState<{ published: boolean; editableProjectId: string | null } | null>(null);
  useEffect(() => {
    const request = new AbortController();
    void api<{ published: boolean; editableProjectId: string | null }>(`/api/scenes/${sceneId}/map-source`, { signal: request.signal })
      .then(result => { if (!request.signal.aborted) setSource(result); }).catch(() => undefined);
    return () => request.abort();
  }, [sceneId]);
  const projectId = source?.editableProjectId;
  return <div className="geometry-source">
    <small>{t(source?.published ? 'geometryPublishedMap' : 'geometrySeparateMap')}</small>
    {projectId && <button type="button" className="quiet-button" onClick={() => onEditMap(projectId)}>{t('geometryOpenMapSource')}</button>}
  </div>;
}
