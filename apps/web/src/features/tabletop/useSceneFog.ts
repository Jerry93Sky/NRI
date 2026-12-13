import { useEffect, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { retryAfterMs } from '../../services/api';
import { reportFogPhase } from './fogTiming';

export function useSceneFog(socket: Socket, sceneId: string | undefined, scope: string, connected: boolean) {
  const [image, setImage] = useState<{ scope: string; url?: string; hasVisibleArea?: boolean; hasSightSource?: boolean; failed?: boolean } | null>(null);
  const [attempt, retry] = useState(0);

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
    async function refresh(clear: boolean, retries = 2) {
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
        if ([409, 429, 503].includes(response.status) && retries > 0) {
          const delay = response.status === 429 || (response.status === 503 && response.headers.has('retry-after'))
            ? retryAfterMs(response) + 100 : 250;
          timer = setTimeout(() => { void refresh(false, retries - 1); }, delay);
          return;
        }
        if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== 'image/webp') {
          clearImage();
          setImage({ scope, failed: true });
          return;
        }
        reportFogPhase('response-received');
        const blob = await response.blob();
        if (!active || request !== version) return;
        reportFogPhase('image-received');
        if (url) URL.revokeObjectURL(url);
        url = URL.createObjectURL(blob);
        setImage({ scope, url, hasVisibleArea: response.headers.get('X-Everdoor-Visible-Area') !== 'no',
          hasSightSource: response.headers.get('X-Everdoor-Sight-Source') !== 'no' });
      } catch {
        if (active && request === version) {
          clearImage();
          setImage({ scope, failed: true });
        }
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
  }, [socket, sceneId, scope, connected, attempt]);

  return { image: connected && sceneId && image?.scope === scope ? image : undefined, retry: () => retry(value => value + 1) };
}
