import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type { GeometryInvalidation, MovedWallSegment, ObstacleFields, SceneGeometry, SceneLight, SceneLighting, SceneObstacle, ScenePoint, SceneSegment } from '@nri/contracts/geometry';
import { api } from '../../services/api';

type ObstacleMode = 'select' | ObstacleFields['kind'];
export type GeometryMode = ObstacleMode | 'LIGHT';
export type GeometryCanvasControls = {
  mode: ObstacleMode;
  obstacles: SceneObstacle[];
  selectedId: string;
  revision: number | undefined;
  editable: boolean;
  groupPreview: MovedWallSegment[] | undefined;
  select: (id: string) => void;
  create: (kind: ObstacleFields['kind'], segment: SceneSegment) => void;
  cutOpening: (wall: SceneObstacle, kind: 'DOOR' | 'WINDOW', from: number, to: number) => void;
  move: (obstacle: SceneObstacle, segment: SceneSegment) => void;
  previewGroup: (wall: SceneObstacle, offset: ScenePoint, segments: MovedWallSegment[]) => void;
  reportError: (code: string) => void;
};
export type LightingCanvasControls = {
  lights: SceneLight[];
  vision?: SceneLighting['vision'];
  selectedAreaId?: string | undefined;
  areaAnchor?: ScenePoint | undefined;
  placeArea?: ((point: ScenePoint) => void) | undefined;
  revision: number | undefined;
  selectedId: string;
  editable: boolean;
  placement: 'new' | 'move' | null;
  select: (id: string) => void;
  place: (point: ScenePoint) => void;
  edit: (id: string, patch: Partial<SceneLight>) => void;
};

type Intent = { path: string; method: 'POST' | 'PATCH' | 'DELETE' | 'PUT'; body: string };
type LightingDraft = { scope: string; revision: number; value: SceneLighting };
type GroupPreview = { scope: string; wall: SceneObstacle; offset: ScenePoint; revision: number; segments: MovedWallSegment[] };
const emptyObstacles: SceneObstacle[] = [];
const fieldsOf = ({ start, end, kind, doorState, visibility, blocksMovement, blocksVision }: SceneObstacle): ObstacleFields =>
  ({ start, end, kind, doorState, visibility, blocksMovement, blocksVision });

export function useSceneGeometry(socket: Socket, scope: string, campaignId: string, sceneId: string, connected: boolean) {
  const [editor, setEditor] = useState<{ scope: string; mode: GeometryMode } | null>(null);
  const mode = scope && editor?.scope === scope ? editor.mode : null;
  const [selection, setSelection] = useState({ scope: '', id: '' });
  const [snapshot, setSnapshot] = useState<{ scope: string; value: SceneGeometry } | null>(null);
  const [error, setError] = useState({ scope: '', code: '' });
  const [pending, setPending] = useState<{ scope: string; intent: Intent; sending: boolean } | null>(null);
  const [preview, setPreview] = useState<GroupPreview | null>(null);
  const [lightDraft, setLightDraft] = useState<LightingDraft | null>(null);
  const [selectedLightId, setSelectedLightId] = useState('');
  const [savedLighting, setSavedLighting] = useState<{ scope: string; revision: number } | null>(null);
  const request = useRef(0);
  const generation = useRef(0);
  const deniedAt = useRef(0);
  const sending = useRef<Intent | null>(null);
  const current = useRef({ scope, connected });
  current.current = { scope, connected };
  const base = `/api/scenes/${sceneId}/geometry`;
  const isCurrent = useCallback(() => Boolean(scope) && current.current.scope === scope, [scope]);
  const updateMode = useCallback((next: GeometryMode | null) => {
    setPreview(null); setError({ scope, code: '' });
    setSavedLighting(null);
    setEditor(scope && next ? { scope, mode: next } : null);
  }, [scope]);
  const select = (id: string) => setSelection({ scope, id });

  const reload = useCallback(async () => {
    if (!scope || !isCurrent() || !current.current.connected) return;
    const sequence = ++request.current;
    const startedIn = generation.current;
    const relevant = () => startedIn === generation.current && isCurrent() && current.current.connected;
    try {
      const value = await api<SceneGeometry>(`${base}?history=1`);
      if (relevant() && sequence > deniedAt.current) {
        setSnapshot((item) => item?.scope === scope && item.value.revision > value.revision ? item : { scope, value });
      }
    } catch (cause) {
      if (sequence !== request.current || !relevant()) return;
      deniedAt.current = sequence;
      setSnapshot(null);
      setError({ scope, code: (cause as Error).message });
    }
  }, [base, isCurrent, scope]);

  const open = Boolean(mode);
  useEffect(() => {
    setEditor((item) => item?.scope === scope ? item : null);
    setPending((item) => item?.scope === scope ? item : null);
    setSelection({ scope, id: '' });
    setPreview(null);
    setLightDraft(null);
    setSelectedLightId('');
    setSavedLighting(null);
    setError({ scope: '', code: '' });
  }, [scope]);
  useEffect(() => {
    setSnapshot(null);
    if (!scope || !connected) return;
    const onChange = (event: GeometryInvalidation) => {
      if (event.campaignId === campaignId && event.sceneId === sceneId) void reload();
    };
    socket.on('geometry:changed', onChange);
    void reload();
    return () => { generation.current++; socket.off('geometry:changed', onChange); };
  }, [campaignId, connected, reload, sceneId, scope, socket]);

  const waiting = pending?.scope === scope ? pending : null;
  const obstacles = connected && snapshot?.scope === scope && open ? snapshot.value.obstacles : emptyObstacles;
  const selected = selection.scope === scope ? obstacles.find(({ id }) => id === selection.id) : undefined;
  const revision = snapshot?.scope === scope ? snapshot.value.revision : undefined;
  const group = preview?.scope === scope ? preview : null;
  const active = connected && revision !== undefined && !waiting;
  const editable = active && !group;
  const history = snapshot?.scope === scope ? snapshot.value.history : undefined;
  const storedLighting = snapshot?.scope === scope ? snapshot.value.lighting : undefined;
  const draftLighting = lightDraft?.scope === scope ? lightDraft : null;
  const lighting = draftLighting?.value ?? storedLighting;
  const lightConflict = Boolean(draftLighting && revision !== undefined && draftLighting.revision !== revision);
  const lightEditable = editable && Boolean(lighting) && !lightConflict;
  const historyEditable = editable && !(mode === 'LIGHT' && draftLighting);
  async function send(intent: Intent) {
    if (!isCurrent() || !current.current.connected || sending.current) return;
    sending.current = intent;
    setPending({ scope, intent, sending: true });
    setError({ scope, code: '' });
    let code = '';
    try {
      const result = await api<{ obstacle?: SceneObstacle; revision?: number } | null>(intent.path, {
        method: intent.method, body: intent.body, recoverable: 'scene',
      });
      if (!isCurrent()) return;
      if (result?.obstacle) select(result.obstacle.id);
      if (intent.method === 'PUT') {
        setLightDraft((draft) => draft?.scope === scope ? null : draft);
        if (result?.revision !== undefined) setSavedLighting({ scope, revision: result.revision });
      }
      await reload();
    } catch (cause) {
      code = (cause as Error).message;
      if (!isCurrent()) return;
      setError({ scope, code });
      await reload();
    } finally {
      if (sending.current === intent) sending.current = null;
      setPending((item) => {
        if (item?.intent !== intent) return item;
        return code === 'OUTCOME_UNKNOWN' ? { scope, intent, sending: false } : null;
      });
    }
  }
  function update(obstacle: SceneObstacle, fields: Partial<ObstacleFields>) {
    if (!editable || snapshot?.scope !== scope) return;
    void send({ path: `${base}/${obstacle.id}`, method: 'PATCH',
      body: JSON.stringify({ ...fieldsOf(obstacle), ...fields, expectedVersion: obstacle.version, expectedRevision: snapshot.value.revision }) });
  }
  function remove(obstacle: SceneObstacle) {
    if (editable) void send({ path: `${base}/${obstacle.id}`, method: 'DELETE', body: JSON.stringify({ expectedVersion: obstacle.version, expectedRevision: revision }) });
  }
  function applyHistory(direction: 'undo' | 'redo') {
    if (historyEditable && (direction === 'undo' ? history?.canUndo : history?.canRedo)) {
      void send({ path: `${base}/history`, method: 'POST', body: JSON.stringify({ direction, expectedRevision: revision }) });
    }
  }
  function changeLighting(mutate: (value: SceneLighting) => SceneLighting) {
    if (!lightEditable || revision === undefined || !lighting) return;
    setLightDraft({ scope, revision, value: mutate(lighting) });
    setSavedLighting(null);
    setError({ scope, code: '' });
  }
  function editLight(id: string, patch: Partial<SceneLight>) {
    changeLighting((value) => ({ ...value, lights: value.lights.map((light) => light.id === id ? { ...light, ...patch } : light) }));
  }
  function saveLighting() {
    if (!lightEditable || !draftLighting) return;
    void send({ path: `/api/scenes/${sceneId}/lighting`, method: 'PUT',
      body: JSON.stringify({ lighting: draftLighting.value, expectedRevision: draftLighting.revision }) });
  }
  function toggleAmbient() {
    setAmbient(storedLighting?.ambient === 'NIGHT' ? 'DAY' : 'NIGHT');
  }
  function setAmbient(ambient: SceneLighting['ambient']) {
    if (!editable || draftLighting || !storedLighting || revision === undefined) return;
    if (storedLighting.ambient === ambient && storedLighting.ambientLevel === undefined) return;
    const lighting = { ...storedLighting, ambient, ambientLevel: undefined };
    void send({ path: `/api/scenes/${sceneId}/lighting`, method: 'PUT',
      body: JSON.stringify({ lighting, expectedRevision: revision }) });
  }
  function confirmGroup() {
    if (!active || !group || group.revision !== revision) return;
    setPreview(null);
    void send({ path: `${base}/${group.wall.id}/move-group`, method: 'POST', body: JSON.stringify({
      offset: group.offset, expectedVersion: group.wall.version, expectedRevision: group.revision,
    }) });
  }
  function setMovementPolicy(enabled: boolean) {
    if (!editable || snapshot?.scope !== scope) return;
    void send({ path: `${base}/movement-policy`, method: 'PATCH',
      body: JSON.stringify({ enabled, expectedRevision: snapshot.value.revision }) });
  }
  function setVisibilityPolicy(enabled: boolean, backgroundMapPublic: boolean) {
    if (!editable || snapshot?.scope !== scope) return;
    void send({ path: `${base}/visibility-policy`, method: 'PATCH',
      body: JSON.stringify({ enabled, backgroundMapPublic, expectedRevision: snapshot.value.revision }) });
  }
  function resetFog() {
    if (!editable || snapshot?.scope !== scope) return;
    void send({ path: `/api/scenes/${sceneId}/fog/reset`, method: 'POST',
      body: JSON.stringify({ expectedRevision: snapshot.value.revision }) });
  }
  const canvas: GeometryCanvasControls | null = mode ? { mode: mode === 'LIGHT' ? 'select' : mode, obstacles,
    selectedId: mode === 'LIGHT' ? '' : selected?.id ?? '',
    revision, editable: editable && mode !== 'LIGHT', select, groupPreview: group?.revision === revision ? group?.segments : undefined,
    create(kind, segment) {
      if (!editable) return;
      void send({ path: base, method: 'POST', body: JSON.stringify({ ...segment, kind, doorState: kind === 'DOOR' ? 'CLOSED' : null,
        visibility: 'STANDARD', blocksMovement: true, blocksVision: kind !== 'WINDOW', expectedRevision: revision }) });
    },
    cutOpening(wall, kind, from, to) {
      if (!editable) return;
      void send({ path: `${base}/${wall.id}/opening`, method: 'POST',
        body: JSON.stringify({ kind, from, to, expectedVersion: wall.version, expectedRevision: revision }) });
    },
    move: update,
    previewGroup(wall, offset, segments) {
      if (!editable || revision === undefined) return;
      setError({ scope, code: '' });
      setPreview({ scope, wall, offset, segments, revision });
    },
    reportError: (code: string) => setError({ scope, code }),
  } : null;
  return { mode, setMode: updateMode, canvas, selected, editable, update, remove, setMovementPolicy, setVisibilityPolicy, resetFog,
    retrySnapshot: () => { setError({ scope, code: '' }); void reload(); },
    group, confirmGroup, cancelGroup: () => setPreview(null), canConfirmGroup: active && group?.revision === revision,
    applyHistory, canUndo: historyEditable && Boolean(history?.canUndo), canRedo: historyEditable && Boolean(history?.canRedo), historyStale: history?.stale,
    lighting, linkedSight: snapshot?.scope === scope ? snapshot.value.linkedSight : undefined,
    ambient: storedLighting?.ambient, toggleAmbient, setAmbient, lightRevision: revision, lightEditable, lightConflict, lightingChanged: Boolean(draftLighting),
    lightingSaved: !draftLighting && savedLighting?.scope === scope && savedLighting.revision === revision,
    changeLighting, editLight, saveLighting,
    discardLighting: () => { setLightDraft(null); setError({ scope, code: '' }); }, selectedLightId, setSelectedLightId,
    saving: waiting?.sending ?? false,
    movementPolicy: snapshot?.scope === scope && connected ? snapshot.value.obstacleMovementEnabled : undefined,
    visibilityPolicy: snapshot?.scope === scope && connected ? {
      enabled: snapshot.value.tacticalVisibilityEnabled, backgroundMapPublic: snapshot.value.backgroundMapPublic,
    } : undefined,
    error: error.scope === scope ? error.code : '', retry: waiting && !waiting.sending ? () => void send(waiting.intent) : null,
    loading: Boolean(scope) && connected && snapshot?.scope !== scope && !(error.scope === scope && error.code),
  };
}
