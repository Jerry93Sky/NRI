import { useEffect, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type { Scene } from './models';

type PlayerDisplay = 'loading' | 'rendered' | 'no-sight' | 'error' | 'no-map';
export type SceneDisplay = PlayerDisplay | 'waiting';
type Snapshot = { scene?: { id: string; version: number }; displays: { userId: string; state: SceneDisplay; sceneId?: string; sceneTitle?: string }[] };

export function useSceneDelivery(socket: Socket, connected: boolean, campaignId: string | undefined, manage: boolean,
  scene: Scene | null, display: PlayerDisplay) {
  const [delivery, setDelivery] = useState<{ campaignId: string; snapshot: Snapshot }>();
  const sceneId = scene?.id;
  const version = scene?.version;

  useEffect(() => {
    if (!connected || !campaignId || manage || !sceneId || !version) return;
    socket.emit('scene:delivery:report', { campaignId, sceneId, version, state: display });
    return () => {
      if (socket.connected) socket.emit('scene:delivery:report', { campaignId, sceneId, version, state: 'loading' });
    };
  }, [socket, connected, campaignId, manage, sceneId, version, display]);

  useEffect(() => {
    if (!connected || !campaignId || !manage) return;
    let active = true;
    function refresh() {
      socket.timeout(2500).emit('scene:delivery:snapshot', campaignId, (error: Error | null, snapshot?: Snapshot) => {
        if (active) setDelivery(error || !snapshot ? undefined : { campaignId: campaignId!, snapshot });
      });
    }
    refresh();
    const timer = setInterval(refresh, 4500);
    return () => { active = false; clearInterval(timer); };
  }, [socket, connected, campaignId, manage]);

  if (!connected || !campaignId || delivery?.campaignId !== campaignId) return [];
  const { snapshot } = delivery;
  return snapshot.displays.map(entry => snapshot.scene?.id === sceneId && snapshot.scene?.version === version
    ? entry : { ...entry, state: 'waiting' as const });
}
