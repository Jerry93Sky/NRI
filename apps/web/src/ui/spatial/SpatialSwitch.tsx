import { useRef, lazy, Suspense, useState, useCallback, useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Socket } from 'socket.io-client';
import { combatCueSchema, type CombatCue, spatialSceneSchema, type SpatialScene } from '@nri/contracts/spatial';
import { api } from '../../services/api';
import type { TableCanvasProps } from '../TableCanvas';
import './spatial.css';

const Village = lazy(() =>
  import('./Village').catch(() => ({
    default: function Unavailable({ fallback }: { fallback: () => void }) {
      useEffect(fallback, [fallback]);
      return <></>;
    },
  })),
);
const SimpleBoard = lazy(() => import('./SpatialBoard'));
const profiles = ['classic', 'low', 'balanced', 'high', 'ultra'] as const;
type Profile = (typeof profiles)[number];
export type Quality = Exclude<Profile, 'classic'>;
const valid = (value: string | null): value is Profile => profiles.some((p) => p === value);

export function SpatialSwitch({
  board,
  socket,
  children,
}: {
  board: TableCanvasProps;
  socket: Socket;
  children: ReactNode;
}) {
  const SpatialBoard = board.village ? Village : SimpleBoard;
  const ru = useTranslation().i18n.language.startsWith('ru');
  const key = 'everdoor.spatial.v1.' + board.viewAsUserId;
  const [choice, setChoice] = useState<Profile>(() => {
    try {
      const p = localStorage.getItem(key);
      if (valid(p)) return p;
    } catch {}
    return 'classic';
  });
  const [enter, setEnter] = useState(false);
  const [error, setError] = useState(false);
  const [cue,setCue]=useState<CombatCue>();
  useEffect(()=>{
    if(!cue)return;
    const timer=setTimeout(()=>setCue(undefined),2600);
    return ()=>clearTimeout(timer);
  },[cue]);
  const [snapshot, setSnapshot] = useState<SpatialScene>();
  const change = useCallback(
    (profile: Profile) => {
      if (profile === 'classic') setEnter(false);
      setChoice(profile);
      setError(false);
      try {
        localStorage.setItem(key, profile);
      } catch {}
    },
    [key],
  );
  const fallback = useCallback(() => {
    // A transient failure belongs to this scene, not the user's saved quality.
    setEnter(false);
    setChoice('classic');
    setError(true);
  }, []);
  // Classic remains authoritative for all edit and calibration tools.
  const editing =
    board.geometry !== null ||
    board.calibrationActive ||
    board.drawMode ||
    board.pointerActive ||
    board.rulerActive ||
    board.selectionMode;
  const active = choice !== 'classic' && board.connected && !editing;
  const id = board.sceneId;
  const refreshPositions=useRef<()=>void>(()=>{});
  const positions=active&&board.village?board.tokens.map(t=>t.id+':'+t.version).join(','):'';
  const lastPositions=useRef(positions);
  useEffect(()=>{
    const initial=!lastPositions.current;
    lastPositions.current=positions;
    if(initial||!positions)return;
    const later=setTimeout(()=>refreshPositions.current(),160);
    return ()=>clearTimeout(later);
  },[positions]);
  useEffect(() => {
    setSnapshot(undefined);setCue(undefined);
    if (!active) return;
    let current: AbortController | undefined;
    let inScene = true;
    const activate = (event: {campaignId:string; sceneId:string}) => {
      if (board.canManage || event.campaignId !== board.spatialCampaignId) return;
      inScene = event.sceneId === id;
      if (!inScene) {
        current?.abort();
        setSnapshot(undefined);
        setCue(undefined);
      } else void refresh();
    };
    const refresh = async () => {
      if (!inScene) return;
      current?.abort();
      const request = (current = new AbortController());
      try {
        const data = spatialSceneSchema.parse(
          await api<unknown>('/api/scenes/' + id + '/spatial', { signal: request.signal, cache: 'no-store' }),
        );
        if (data.sceneId !== id) throw Error('SCENE_CHANGED');
        if (!request.signal.aborted) setSnapshot(data);
      } catch {
        if (!request.signal.aborted) fallback();
      }
    };
    const update = (e: { sceneId: string }) => {
      if (e.sceneId === id) void refresh();
    };
    socket.on('scene:activated', activate);
    socket.on('spatial:invalidated', update);
    const combat=(raw:unknown)=>{
      const parsed=combatCueSchema.safeParse(raw);
      if(parsed.success&&parsed.data.sceneId===id)setCue(parsed.data);
    };
    socket.on('spatial:combat',combat);
    socket.on('character:changed',refresh);
    refreshPositions.current=refresh;
    socket.on('connect',refresh);
    void refresh();
    return () => {
      refreshPositions.current=()=>{};
      current?.abort();
      socket.off('scene:activated', activate);
      socket.off('spatial:invalidated', update);
      socket.off('spatial:combat',combat);
      socket.off('character:changed',refresh);
      socket.off('connect',refresh);
    };
  }, [active, id, socket, fallback, board.canManage, board.spatialCampaignId]);
  return (
    <>
      {!active ? (
        children
      ) : !snapshot || snapshot.sceneId !== id ? (
        <div className="canvas-loading" role="status">
          {ru ? 'Проверяем доступ…' : 'Checking access…'}
        </div>
      ) : (
        <Suspense
          fallback={
            <div className="canvas-loading" role="status">
              {board.village
                ? ru
                  ? 'Ольховый брод · загрузка деревни и фигур…'
                  : 'Alder Ford · loading village and figures…'
                : '3D…'}
            </div>
          }
        >
          <SpatialBoard
            enterStudio={enter}
            key={id}
            board={{...board,combatCue:cue}}
            scene={snapshot}
            quality={choice} setQuality={change}
            fallback={fallback}
            ru={ru}
          />
        </Suspense>
      )}
      <div className="spatial-switch">
        <select
          aria-label={ru ? 'Отображение сцены' : 'Scene view'}
          value={choice}
          data-testid="spatial-profile"
          onChange={(e) => {
            if (valid(e.target.value)) change(e.target.value);
          }}
        >
          {profiles.map((q) => (
            <option key={q} value={q}>
              {q === 'classic' ? 'Classic' : q === 'balanced' ? '3D Medium' : '3D ' + q.charAt(0).toUpperCase() + q.slice(1)}
            </option>
          ))}
        </select>
        {board.village && choice === 'classic' && !editing && (
          <button
            className="ws-direct"
            onClick={() => {
              setEnter(true);
              change('balanced');
            }}
          >
            {board.canManage ? '⚒ Мастерская 3D' : '⚔ Игра 3D'}
          </button>
        )}
        {error ? (
          <span role="alert">
            {ru
              ? '3D недоступно. Проверьте план сцены, доступ и WebGL 2. Включён Classic.'
              : '3D unavailable. Check layout, access and WebGL 2. Switched to Classic.'}
          </span>
        ) : editing && choice !== 'classic' ? (
          <span>{ru ? 'Редактирование в Classic' : 'Editing in Classic'}</span>
        ) : null}
      </div>
    </>
  );
}
