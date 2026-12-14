import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Socket } from 'socket.io-client';
import type { PublicToken } from '@nri/contracts';
import type { PlayerDoor, PlayerDoorCommand } from '@nri/contracts/player-doors';
import { api, RequestRateLimited } from '../../services/api';

const en = {
  label: 'Nearby doors', open: 'Open door', close: 'Close door', locked: 'Locked door', token: 'your token',
  directions: { NORTH: 'North of', SOUTH: 'South of', EAST: 'East of', WEST: 'West of', HERE: 'At' },
  unavailable: 'Door unavailable. Check your token and try again.',
  unknown: 'The door may have changed. Retry the same action.',
  retry: 'Retry door action',
};
const ru = {
  label: 'Двери рядом', open: 'Открыть дверь', close: 'Закрыть дверь', locked: 'Дверь заперта', token: 'ваш токен',
  directions: { NORTH: 'К северу от', SOUTH: 'К югу от', EAST: 'К востоку от', WEST: 'К западу от', HERE: 'Рядом' },
  unavailable: 'Действие с дверью недоступно. Проверьте положение токена.',
  unknown: 'Дверь могла изменить состояние. Повторите то же действие.',
  retry: 'Повторить действие с дверью',
};

type DoorIntent = { doorId: string; input: PlayerDoorCommand };

export function PlayerDoorActions({ campaignId, viewerId, sceneId, socket, connected, tokens, spatial }: {
  campaignId: string;
  viewerId: string;
  sceneId: string;
  socket: Socket;
  connected: boolean;
  tokens: PublicToken[];
  spatial?: boolean;
}) {
  const { i18n } = useTranslation();
  const copy = i18n.language.startsWith('ru') ? ru : en;
  const panelId = useId();
  const [doors, setDoors] = useState<PlayerDoor[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<'unavailable' | 'unknown'>();
  const [retry, setRetry] = useState<DoorIntent>();
  const latest = useRef(0);
  const reading = useRef<AbortController | null>(null);
  const inScene = useRef(true);
  const sending = useRef(false);
  const scope = useRef(0);
  const base = `/api/scenes/${sceneId}/doors`;

  const retryTimer = useRef<number | undefined>(undefined);
  const refresh = useCallback(async function loadDoors(attempts = 2): Promise<void> {
    window.clearTimeout(retryTimer.current);
    const request = ++latest.current;
    reading.current?.abort();
    if (!connected || !inScene.current) { setDoors([]); return; }
    const controller = new AbortController();
    reading.current = controller;
    try {
      const [response, { playerDoorListSchema }] = await Promise.all([
        api<unknown>(base, { cache: 'no-store', signal: controller.signal }),
        import('@nri/contracts/player-doors'),
      ]);
      const { doors } = playerDoorListSchema.parse(response);
      if (request === latest.current) setDoors(doors);
    } catch (error) {
      if (request !== latest.current) return;
      setDoors([]);
      if (attempts && error instanceof RequestRateLimited) {
        retryTimer.current = window.setTimeout(() => {
          if (request === latest.current) void loadDoors(attempts - 1);
        }, error.retryAfterMs + 100);
      }
    }
  }, [base, connected]);

  useEffect(() => {
    const invalidate = () => {
      latest.current++;
      scope.current++;
      reading.current?.abort();
      window.clearTimeout(retryTimer.current);
      setDoors([]); setRetry(undefined); setNotice(undefined); setExpanded(false);
    };
    const activate = (event: { campaignId: string; sceneId: string }) => {
      if (event.campaignId !== campaignId || !event.sceneId) return;
      inScene.current = event.sceneId === sceneId;
      if (!inScene.current) invalidate();
      else void refresh();
    };
    const membership = (event: { campaignId: string; userId: string }) => {
      if (event.campaignId !== campaignId || event.userId !== viewerId) return;
      invalidate();
      void refresh();
    };
    const removed = (event: { campaignId: string; userId: string }) => {
      if (event.campaignId !== campaignId || event.userId !== viewerId) return;
      inScene.current = false;
      invalidate();
    };
    socket.on('scene:activated', activate);
    socket.on('membership:changed', membership);
    socket.on('membership:removed', removed);
    const onChanged = (event: { sceneId: string }) => {
      if (event.sceneId === sceneId) void refresh();
    };
    void refresh();
    socket.on('scene:visibility:invalidated', onChanged);
    if (spatial) socket.on('spatial:invalidated', onChanged);
    return () => {
      latest.current++;
      window.clearTimeout(retryTimer.current);
      reading.current?.abort();
      socket.off('scene:activated', activate);
      socket.off('membership:changed', membership);
      socket.off('membership:removed', removed);
      socket.off('scene:visibility:invalidated', onChanged);
      if (spatial) socket.off('spatial:invalidated', onChanged);
    };
  }, [campaignId, viewerId, refresh, sceneId, socket, spatial]);
  // The no-fog demo does not get fog updates after a token moves.
  const positions = spatial ? tokens.map(t => [t.id,t.x,t.y].join(':')).join('|') : '';
  const previous = useRef(positions);
  useEffect(() => {
    if (!spatial || previous.current === positions) return;
    const id = window.setTimeout(() => { previous.current = positions; void refresh(); }, 180);
    return () => window.clearTimeout(id);
  }, [positions, spatial, refresh]);

  useEffect(() => () => { scope.current++; }, [sceneId]);

  async function send(intent: DoorIntent) {
    if (!connected || !inScene.current || sending.current) return;
    sending.current = true;
    const originalScope = scope.current;
    setBusy(true);
    setNotice(undefined);
    setRetry(undefined);
    try {
      await api<null>(base + '/' + intent.doorId, {
        method: 'PATCH', recoverable: 'scene', body: JSON.stringify(intent.input),
      });
    } catch (error) {
      if (scope.current !== originalScope) return;
      if (error instanceof Error && error.message === 'OUTCOME_UNKNOWN') {
        setNotice('unknown');
        setRetry(intent);
      } else setNotice('unavailable');
    } finally {
      sending.current = false;
      setBusy(false);
      if (scope.current === originalScope) {
        void refresh();
      }
    }
  }

  if (!connected || (!doors.length && !notice)) return null;
  return <div className="geometry-tools player-door-tools">
    <button type="button" className="quiet-button" aria-expanded={expanded} aria-controls={panelId}
      onClick={() => setExpanded((open) => !open)}>{copy.label}</button>
    {expanded && <div id={panelId} className="geometry-editor" role="group" aria-label={copy.label}>
      {doors.map((door) => {
        const tokenName = tokens.find(({ id }) => id === door.tokenId)?.name ?? copy.token;
        const position = `${copy.directions[door.direction]} ${tokenName}`;
        const state = door.state === 'OPEN' ? 'CLOSED' : 'OPEN';
        const label = door.state === 'LOCKED' ? copy.locked : state === 'OPEN' ? copy.open : copy.close;
        return <span className="geometry-properties" key={door.id}>
          <span>{position}</span>
          <button type="button" className="quiet-button" aria-label={`${label} · ${position}`}
            disabled={busy || Boolean(retry) || door.state === 'LOCKED'} onClick={() => void send({ doorId: door.id,
              input: { tokenId: door.tokenId, state, expectedVersion: door.version } })}>{label}</button>
        </span>;
      })}
      {notice && <span role="status">{copy[notice]}</span>}
      {retry && <button type="button" className="quiet-button" disabled={busy} onClick={() => void send(retry)}>{copy.retry}</button>}
    </div>}
  </div>;
}
