// Only completed, authorized WebPs. Scope each entry to one campaign, scene and player.
// The caller must compute both masks from the current database state and revalidate before sending.
const maximumEntries = 8;
const maximumBytes = 8 * 1024 * 1024;
const lifetimeMs = 12_000;
type Entry = { state: string; image: Buffer; expires: number };
const entries = new Map<string, Entry>();
const inFlight = new Map<string, Promise<Buffer>>();
let bytes = 0;

function discard(key: string) {
  const entry = entries.get(key);
  if (entry) {
    bytes -= entry.image.length;
    entries.delete(key);
  }
}

export function cachedPlayerFog(key: string, state: string) {
  const entry = entries.get(key);
  if (!entry) return undefined;
  if (entry.expires <= performance.now() || entry.state !== state) {
    discard(key);
    return undefined;
  }
  return entry.image;
}

export function rememberPlayerFog(key: string, state: string, image: Buffer) {
  if (image.length > maximumBytes) return;
  discard(key);
  while (entries.size >= maximumEntries || bytes + image.length > maximumBytes) {
    const oldest = entries.keys().next();
    if (oldest.done) break;
    discard(oldest.value);
  }
  entries.set(key, { state, image, expires: performance.now() + lifetimeMs });
  bytes += image.length;
}

export function joinPlayerFogRaster(audience: string, state: string, render: () => Promise<Buffer>) {
  const key = JSON.stringify([audience, state]);
  const existing = inFlight.get(key);
  if (existing) return { image: existing, joined: true };
  if (inFlight.size >= maximumEntries) return { image: render(), joined: false };
  // Share the computed bytes; each waiter owns its session checks, cancellation and exploration write.
  const image = Promise.resolve().then(render).finally(() => { inFlight.delete(key); });
  inFlight.set(key, image);
  return { image, joined: false };
}
