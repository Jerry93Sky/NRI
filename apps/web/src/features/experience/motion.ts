import { useLayoutEffect, useState } from 'react';

const preferenceKey = 'everdoor.decorative-motion';
const reducedQuery = '(prefers-reduced-motion: reduce)';

function savedPreference() {
  try { return localStorage.getItem(preferenceKey) !== 'off'; }
  catch { return true; }
}

export function motionEnabled() {
  return document.documentElement.dataset.motion !== 'off' && !document.hidden && !matchMedia(reducedQuery).matches;
}

export function useMotionPreference() {
  const [enabled, setEnabled] = useState(savedPreference);
  const [reduced, setReduced] = useState(() => matchMedia(reducedQuery).matches);
  useLayoutEffect(() => {
    const media = matchMedia(reducedQuery);
    const onSystem = () => setReduced(media.matches);
    const onStore = (event: StorageEvent) => { if (!event.key || event.key === preferenceKey) setEnabled(savedPreference()); };
    media.addEventListener('change', onSystem);
    window.addEventListener('storage', onStore);
    return () => { media.removeEventListener('change', onSystem); window.removeEventListener('storage', onStore); };
  }, []);
  useLayoutEffect(() => {
    document.documentElement.dataset.motion = enabled && !reduced ? 'on' : 'off';
  }, [enabled, reduced]);
  return {
    enabled: enabled && !reduced, reduced,
    toggle() {
      const next = !enabled;
      setEnabled(next);
      try { localStorage.setItem(preferenceKey, next ? 'on' : 'off'); } catch { /* The preference still applies in this page. */ }
    },
  };
}

/** Finish immediately when interrupted so leaving a page never leaves a pending timer. */
export function motionDelay(ms: number, signal: AbortSignal) {
  if (signal.aborted || !motionEnabled()) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = window.setTimeout(finish, ms);
    signal.addEventListener('abort', finish, { once: true });
  });
}
