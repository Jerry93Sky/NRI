import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type { GeometryInvalidation, MovedWallSegment, ObstacleFields, SceneGeometry, SceneObstacle, ScenePoint, SceneSegment } from '@nri/contracts/geometry';
import { api } from '../../services/api';

export type GeometryMode = 'select' | ObstacleFields['kind'];
export type GeometryCanvasControls = {
  mode: GeometryMode;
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

type Intent = { path: string; method: 'POST' | 'PATCH' | 'DELETE'; body: string };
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
  const request = useRef(0);
  const generation = useRef(0);
  const deniedAt = useRef(0);
  const sending = useRef<Intent | null>(null);
  const current = useRef({ scope, connected, mode });
  current.current = { scope, connected, mode };
  const base = `/api/scenes/${sceneId}/geometry`;
  const isCurrent = useCallback(() => current.current.scope === scope && Boolean(current.current.mode), [scope]);
  const updateMode = useCallback((next: GeometryMode | null) => {
    setPreview(null); setError({ scope, code: '' });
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
    setError({ scope: '', code: '' });
  }, [scope]);
  useEffect(() => {
    setSnapshot(null);
    if (!open || !scope || !connected) return;
    const onChange = (event: GeometryInvalidation) => {
      if (event.campaignId === campaignId && event.sceneId === sceneId) void reload();
    };
    socket.on('geometry:changed', onChange);
    void reload();
    return () => { generation.current++; socket.off('geometry:changed', onChange); };
  }, [campaignId, connected, open, reload, sceneId, scope, socket]);

  const waiting = pending?.scope === scope ? pending : null;
  const obstacles = connected && snapshot?.scope === scope && open ? snapshot.value.obstacles : emptyObstacles;
  const selected = selection.scope === scope ? obstacles.find(({ id }) => id === selection.id) : undefined;
  const revision = snapshot?.scope === scope ? snapshot.value.revision : undefined;
  const group = preview?.scope === scope ? preview : null;
  const active = connected && revision !== undefined && !waiting;
  const editable = active && !group;
  const history = snapshot?.scope === scope ? snapshot.value.history : undefined;
  async function send(intent: Intent) {
    if (!isCurrent() || !current.current.connected || sending.current) return;
    sending.current = intent;
    setPending({ scope, intent, sending: true });
    setError({ scope, code: '' });
    let code = '';
    try {
      const result = await api<{ obstacle?: SceneObstacle } | null>(intent.path, {
        method: intent.method, body: intent.body, recoverable: 'scene',
      });
      if (!isCurrent()) return;
      if (result?.obstacle) select(result.obstacle.id);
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
    if (editable && (direction === 'undo' ? history?.canUndo : history?.canRedo)) {
      void send({ path: `${base}/history`, method: 'POST', body: JSON.stringify({ direction, expectedRevision: revision }) });
    }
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
  const canvas: GeometryCanvasControls | null = mode ? { mode, obstacles, selectedId: selected?.id ?? '',
    revision, editable, select, groupPreview: group?.revision === revision ? group?.segments : undefined,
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
    group, confirmGroup, cancelGroup: () => setPreview(null), canConfirmGroup: active && group?.revision === revision,
    applyHistory, canUndo: editable && Boolean(history?.canUndo), canRedo: editable && Boolean(history?.canRedo), historyStale: history?.stale,
    saving: waiting?.sending ?? false,
    movementPolicy: snapshot?.scope === scope && connected ? snapshot.value.obstacleMovementEnabled : undefined,
    visibilityPolicy: snapshot?.scope === scope && connected ? {
      enabled: snapshot.value.tacticalVisibilityEnabled, backgroundMapPublic: snapshot.value.backgroundMapPublic,
    } : undefined,
    error: error.scope === scope ? error.code : '', retry: waiting && !waiting.sending ? () => void send(waiting.intent) : null,
    loading: open && connected && snapshot?.scope !== scope && !(error.scope === scope && error.code),
  };
}
