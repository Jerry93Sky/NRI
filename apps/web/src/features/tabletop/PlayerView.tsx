import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PublicSceneLayer, PublicSceneObject, PublicToken } from '@nri/contracts';
import type { LinkedSceneSight, SceneVision } from '@nri/contracts/geometry';

import type { Member, Scene } from './models';
import './playerView.css';

const TableCanvas = lazy(async () => ({ default: (await import('../../ui/TableCanvas')).TableCanvas }));

type Snapshot = { scene: Scene; layers: PublicSceneLayer[]; objects: PublicSceneObject[]; tokens: PublicToken[] };
const ignore = () => {};
const deny = () => false;

function ProjectedMap({ endpoint, ru, playerId, revision }: { endpoint: string; ru: boolean; playerId: string; revision: number }) {
  const [data, setData] = useState<{ snapshot: Snapshot; map?: string }>();
  const [failed, setFailed] = useState(false);
  const blobUrl = useRef<string | undefined>(undefined);
  useEffect(() => () => { if (blobUrl.current) URL.revokeObjectURL(blobUrl.current); }, []);
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal, cache: 'no-store' as const };
    async function read() {
      const result = await fetch(endpoint, options);
      if (!result.ok) throw new Error('View unavailable');
      const snapshot: Snapshot = await result.json();
      let map: string | undefined;
      let nextBlob: string | undefined;
      if (snapshot.scene.fogEnabled) {
        const image = await fetch(endpoint + '/fog', options);
        if (!image.ok || !image.headers.get('content-type')?.startsWith('image/webp')) throw new Error('Fog unavailable');
        const blob = await image.blob();
        if (controller.signal.aborted) return;
        nextBlob = URL.createObjectURL(blob);
        map = nextBlob;
      } else if (snapshot.scene.backgroundAssetId) {
        map = endpoint + '/assets/' + snapshot.scene.backgroundAssetId;
      }
      if (controller.signal.aborted) {
        if (nextBlob) URL.revokeObjectURL(nextBlob);
        return;
      }
      if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
      blobUrl.current = nextBlob;
      setFailed(false);
      setData({ snapshot, ...(map ? { map } : {}) });
    }
    void read().catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [endpoint, revision]);
  if (failed) return <p role="alert">{ru ? 'Не удалось получить обзор. Обновите снимок.' : 'View unavailable. Refresh the snapshot.'}</p>;
  if (!data) return <p role="status">{ru ? 'Загрузка обзора…' : 'Loading player view…'}</p>;
  const { scene, layers, tokens, objects } = data.snapshot;
  return <div className="preview-map"><Suspense fallback={<p role="status">{ru ? 'Загрузка карты…' : 'Loading map…'}</p>}><TableCanvas previewOnly geometry={null} connected interactionScope={endpoint} sceneId={scene.id} projection={scene.projection} viewAsUserId={playerId}
    tokens={tokens} objects={objects} canManage={false} activeLayerId="" layerSortOrder={Object.fromEntries(layers.map(l => [l.id, l.sortOrder]))}
    assetBase={endpoint + '/assets'} sceneWidth={scene.width} sceneHeight={scene.height} gridSize={scene.gridSize}
    gridColor={scene.gridColor} gridOpacity={scene.gridOpacity} gridOffsetX={scene.gridOffsetX} gridOffsetY={scene.gridOffsetY}
    gridEnabled={scene.gridEnabled} snapToGrid={false} backgroundUrl={data.map} cameraX={scene.cameraX} cameraY={scene.cameraY}
    cameraZoom={scene.cameraZoom} unitsPerCell={scene.unitsPerCell} unitLabel={scene.unitLabel}
    selectedTokenIds={[]} rulerActive={false} rulerLabel="" calibrationActive={false} selectionMode={false} selectionLabel=""
    pointerActive={false} pointerLabel="" gridPreviewSize={null} gridPreviewOffsetX={null} gridPreviewOffsetY={null} drawMode={false}
    fitLabel={ru ? 'Вписать сцену' : 'Fit scene'} canEdit={deny} canEditObject={deny} onEditObject={ignore} onMove={ignore}
    onMoveGroup={ignore} onSharePointer={ignore} onCreateDrawing={ignore} onSelectTokens={ignore} onDropTokenAsset={ignore}
    onCalibrationComplete={ignore} onRendererError={() => setFailed(true)} /></Suspense></div>;
}

export function PlayerView({ sceneId, members, tokens, fog, vision, sceneRevision, linkedSight }: {
  sceneId: string; members: Member[]; tokens?: PublicToken[]; fog?: boolean;
  vision?: SceneVision | undefined; sceneRevision?: number | undefined;
  linkedSight?: LinkedSceneSight[] | undefined;
}) {
  const { i18n } = useTranslation();
  const ru = i18n.resolvedLanguage?.startsWith('ru') ?? false;
  const [open, setOpen] = useState(false);
  const [selection, select] = useState('');
  const [version, refresh] = useState(0);
  const players = members.filter(m => m.role === 'PLAYER');
  const player = players.find(m => m.userId === selection) ?? players[0];
  const dialog = useRef<HTMLDialogElement>(null);
  const sightKey = JSON.stringify(linkedSight ?? []);
  const currentState = useRef({ tokens, sceneRevision, sightKey });
  useEffect(() => {
    const el = dialog.current;
    if (open) el?.showModal();
    return () => el?.close();
  }, [open]);
  useEffect(() => {
    const changed = currentState.current.tokens !== tokens || currentState.current.sceneRevision !== sceneRevision ||
      currentState.current.sightKey !== sightKey;
    currentState.current = { tokens, sceneRevision, sightKey };
    if (!open || !changed) return;
    const timer = setTimeout(() => refresh((value) => value + 1), 80);
    return () => clearTimeout(timer);
  }, [open, tokens, sceneRevision, sightKey]);
  const party = vision?.enabled && vision.shareParty ? new Set(players.map(({ userId }) => userId)) : undefined;
  const canSee = tokens?.some((token) => {
    if (!token.ownerUserId || token.hidden || (token.ownerUserId !== player?.userId && !party?.has(token.ownerUserId))) return false;
    const override = vision?.enabled ? vision.profiles?.find(({ tokenId }) => tokenId === token.id) : undefined;
    const linked = vision?.enabled ? linkedSight?.find(({ tokenId }) => tokenId === token.id) : undefined;
    const profile = override?.profile ?? linked?.profile;
    const range = (override ? override.normalRangeCells : linked?.normalRangeCells) ?? token.visionRadius ?? 0;
    if (!profile) return range > 0;
    return profile.capabilities.some(({ sense }) => sense === 'blindsight' || (!profile.blinded &&
      (sense === 'darkvision' || sense === 'truesight' || (sense === 'normal' && range > 0))));
  });
  const label = ru ? 'Глазами игрока' : 'Player view';
  return <><button type="button" className="quiet-button" onClick={() => setOpen(true)}>{label}</button>
    {open && <dialog ref={dialog} className="player-view-dialog" aria-label={label} onCancel={() => setOpen(false)}>
      <header><h2>{label}</h2><button type="button" aria-label={ru ? 'Закрыть' : 'Close'} onClick={() => setOpen(false)}>×</button></header>
      {player ? <><div className="preview-controls">
        <label>{ru ? 'Участник' : 'Player'} <select aria-label={ru ? 'Участник' : 'Player'} value={player.userId}
          onChange={event => select(event.target.value)}>
          {players.map(m => <option key={m.userId} value={m.userId}>{m.displayName}</option>)}</select></label>
        <button type="button" onClick={() => refresh(v => v + 1)}>{ru ? 'Обновить снимок' : 'Refresh snapshot'}</button>
      </div>
      {fog && tokens && !canSee &&
        <p className="preview-vision-warning">{ru ? 'У игрока нет видимого токена с настроенным зрением.' : 'This player has no visible token with vision configured.'}</p>}
      <ProjectedMap key={[sceneId, player.userId].join('/')} endpoint={'/api/scenes/' + sceneId + '/player-view/' + player.userId}
        ru={ru} playerId={player.userId} revision={version} /></>
      : <p>{ru ? 'Пригласите игрока в кампанию для просмотра его карты.' : 'Invite a player to see their map.'}</p>}
    </dialog>}</>;
}
