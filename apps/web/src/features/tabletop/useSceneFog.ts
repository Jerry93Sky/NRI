import { useEffect, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { retryAfterDelay } from '../../services/retryAfter';
import { layeredFogMedia } from '@nri/contracts/private-fog';
import { LayeredFogComposite } from './layeredFog';
import { reportFogPhase } from './fogTiming';

export function useSceneFog(socket: Socket, sceneId: string | undefined, scope: string, connected: boolean) {
  const [image, setImage] = useState<{ scope: string; url?: string; layered?: { canvas: HTMLCanvasElement; sequence: number } } | null>(null);

  useEffect(() => {
    if (!sceneId || !scope || !connected) return;
    let active = true;
    let version = 0;
    let pending: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let invalidationTimer: ReturnType<typeof setTimeout> | undefined;
    let url: string | undefined;
    let nextAllowedFetch = 0;
    const enabled = new URLSearchParams(location.search).get('fogLayers') === '1';
    let composite = new LayeredFogComposite();
    const clearImage = () => {
      if (url) URL.revokeObjectURL(url);
      url = undefined;
      composite = new LayeredFogComposite();
      setImage((current) => current?.scope === scope ? null : current);
    };
    async function refresh(clear: boolean, retry = true, fullFrame = false) {
      const request = ++version;
      pending?.abort();
      clearTimeout(timer);
      if (clear) clearImage();
      const waiting = nextAllowedFetch - Date.now();
      if (waiting > 0) {
        timer = setTimeout(() => { void refresh(false, retry); }, waiting);
        return;
      }
      const controller = new AbortController();
      pending = controller;
      try {
        reportFogPhase('fetch-started');
        const headers = enabled && !fullFrame
          ? { Accept: layeredFogMedia, ...(composite.receipt && { 'x-everdoor-fog-base': composite.receipt }) }
          : undefined;
        const response = await fetch(`/api/scenes/${sceneId}/fog`, {
          cache: 'no-store', signal: controller.signal, ...(headers && { headers }),
        });
        if (!active || request !== version) return;
        if (response.status === 409 || response.status === 429 || response.status === 503) {
          if (response.status === 429) clearImage();
          const delay = response.status === 409 ? 250 : retryAfterDelay(response.headers, 250);
          if (delay !== null) {
            nextAllowedFetch = Date.now() + delay;
            if (retry) {
              timer = setTimeout(() => { void refresh(false, false); }, delay);
              return;
            }
          }
        }
        const contentType = response.headers.get('content-type')?.split(';')[0];
        if (response.ok && contentType === layeredFogMedia && enabled && !fullFrame) {
          reportFogPhase('response-received');
          try {
            const packet: unknown = await response.json();
            reportFogPhase('image-received');
            const canvas = await composite.apply(packet, () => active && request === version);
            if (!canvas || !active || request !== version) return;
            if (url) URL.revokeObjectURL(url);
            url = undefined;
            setImage({ scope, layered: { canvas, sequence: request } });
          } catch {
            if (active && request === version) void refresh(true, false, true);
          }
          return;
        }
        if (!response.ok || contentType !== 'image/webp') {
          clearImage();
          return;
        }
        reportFogPhase('response-received');
        const blob = await response.blob();
        if (!active || request !== version) return;
        reportFogPhase('image-received');
        if (url) URL.revokeObjectURL(url);
        composite = new LayeredFogComposite();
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

  return connected && sceneId && image?.scope === scope ? image : undefined;
}
