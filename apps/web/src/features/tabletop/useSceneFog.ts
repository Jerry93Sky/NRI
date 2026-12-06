import { useEffect, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { reportFogPhase } from './fogTiming';

export function useSceneFog(socket: Socket, sceneId: string | undefined, scope: string, connected: boolean) {
  const [image, setImage] = useState<{ scope: string; url: string } | null>(null);

  useEffect(() => {
    if (!sceneId || !scope || !connected) return;
    let active = true;
    let version = 0;
    let pending: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let invalidationTimer: ReturnType<typeof setTimeout> | undefined;
    let url: string | undefined;
    const clearImage = () => {
      if (url) URL.revokeObjectURL(url);
      url = undefined;
      setImage((current) => current?.scope === scope ? null : current);
    };
    async function refresh(clear: boolean, retry = true) {
      const request = ++version;
      pending?.abort();
      clearTimeout(timer);
      const controller = new AbortController();
      pending = controller;
      if (clear) clearImage();
      try {
        reportFogPhase('fetch-started');
        const response = await fetch(`/api/scenes/${sceneId}/fog`, { cache: 'no-store', signal: controller.signal });
        if (!active || request !== version) return;
        if ((response.status === 409 || response.status === 503) && retry) {
          timer = setTimeout(() => { void refresh(false, false); }, 250);
          return;
        }
        if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== 'image/webp') {
          clearImage();
          return;
        }
        reportFogPhase('response-received');
        const blob = await response.blob();
        if (!active || request !== version) return;
        reportFogPhase('image-received');
        if (url) URL.revokeObjectURL(url);
        url = URL.createObjectURL(blob);
        setImage({ scope, url });
      } catch {
        if (active && request === version) clearImage();
      }
    }
    function invalidate(event: { sceneId: string; refreshSceneMetadata?: boolean; clearFog?: boolean }) {
      if (event.sceneId !== sceneId) return;
      reportFogPhase('invalidated');
      ++version;
      pending?.abort();
      clearTimeout(timer);
      if (event.refreshSceneMetadata || event.clearFog) clearImage();
      if (invalidationTimer !== undefined) return;
      invalidationTimer = setTimeout(() => {
        invalidationTimer = undefined;
        void refresh(false);
      }, 50);
    }
    socket.on('scene:visibility:invalidated', invalidate);
    void refresh(true);
    return () => {
      active = false;
      pending?.abort();
      clearTimeout(timer);
      clearTimeout(invalidationTimer);
      clearImage();
      socket.off('scene:visibility:invalidated', invalidate);
    };
  }, [socket, sceneId, scope, connected]);

  return connected && sceneId && image?.scope === scope ? image.url : undefined;
}
