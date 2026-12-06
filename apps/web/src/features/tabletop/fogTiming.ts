type FogPhase = 'move-dispatch' | 'move-acknowledged' | 'invalidated' | 'fetch-started' |
  'response-received' | 'image-received' | 'texture-ready' | 'pixi-rendered' | 'next-frame';

declare global {
  interface Window { __everdoorFogTiming?: (phase: FogPhase, timestamp: number) => void }
}

// An opt-in local browser probe. No identifiers, images, URLs or player data leave the page.
export function reportFogPhase(phase: FogPhase) {
  window.__everdoorFogTiming?.(phase, performance.now());
}
