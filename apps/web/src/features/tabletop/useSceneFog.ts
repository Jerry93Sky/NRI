import { useEffect, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { reportFogPhase } from './fogTiming';
import { fogLabMediaType } from '@nri/contracts';
import { decodeFogLab, releaseFogLabFrame, retainFogLabFrame, type FogLabFrame } from './protectedFogLab';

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
    let labFrame: FogLabFrame | undefined;
    const lab = location.protocol === 'http:' && location.hostname === '127.0.0.1' && location.port === '4256'
      ? window.__everdoorFogLab : undefined;
    const releaseUrl = () => {
      if (url && !releaseFogLabFrame(url)) URL.revokeObjectURL(url);
    };
    const clearImage = () => {
      releaseUrl();
      url = undefined;
      labFrame = undefined;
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
        const headers = lab ? { 'x-everdoor-fog-lab': lab, ...(labFrame && { 'x-everdoor-fog-lab-base': labFrame.revision }) } : undefined;
        const response = await fetch(`/api/scenes/${sceneId}/fog`, { cache: 'no-store', signal: controller.signal, ...(headers && { headers }) });
        if (!active || request !== version) return;
        if (lab && response.status === 429) {
          clearImage();
          const waitSeconds = Number(response.headers.get('retry-after'));
          if (retry && waitSeconds > 0 && waitSeconds <= 60) {
            timer = setTimeout(() => { void refresh(false, false); }, waitSeconds * 1000 + 100);
          }
          return;
        }
        if ((response.status === 409 || response.status === 503) && retry) {
          timer = setTimeout(() => { void refresh(false, false); }, 250);
          return;
        }
        if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== (lab ? fogLabMediaType : 'image/webp')) {
          clearImage();
          return;
        }
        reportFogPhase('response-received');
        if (lab) {
          const next = await decodeFogLab(response, labFrame, lab, () => {
            if (active && request === version) reportFogPhase('image-received');
          });
          if (!active || request !== version) return;
          releaseUrl();
          labFrame = next;
          url = retainFogLabFrame(next);
          setImage({ scope, url });
          return;
        }
        const blob = await response.blob();
        if (!active || request !== version) return;
        reportFogPhase('image-received');
        releaseUrl();
        url = URL.createObjectURL(blob);
        setImage({ scope, url });
      } catch {
        if (active && request === version) {
          clearImage();
          if (lab && retry) timer = setTimeout(() => { void refresh(false, false); }, 100);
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
  }, [socket, sceneId, scope, connected]);

  return connected && sceneId && image?.scope === scope ? image.url : undefined;
}
