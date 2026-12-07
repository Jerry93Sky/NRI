export function retryAfterDelay(headers: Headers, fallback = 1000) {
  const header = headers.get('Retry-After')?.trim();
  const delay = !header ? fallback : /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
  if (!Number.isFinite(delay) || delay > 60_000) return null;
  return Math.max(0, delay) + 125 + Math.floor(Math.random() * 375);
}

export function waitToRetry(delay: number, signal?: AbortSignal | null) {
  signal?.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, delay);
    function abort() {
      clearTimeout(timer);
      reject(signal?.reason);
    }
    signal?.addEventListener('abort', abort, { once: true });
  });
}
