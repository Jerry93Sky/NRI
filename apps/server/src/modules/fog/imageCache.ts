// Only completed, authorized WebPs. Scope each entry to one campaign, scene and player.
// The caller must compute both masks from the current database state and revalidate before sending.
const maximumEntries = 8;
const maximumBytes = 8 * 1024 * 1024;
const lifetimeMs = 12_000;
type Entry = { state: string; image: Buffer; expires: number };
const entries = new Map<string, Entry>();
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
