// Isolated test runs only. Never return private scene timing or identifiers to HTTP clients.
type Admission = { active: number; queued: number; peakActive: number };

export function createFogProfile(probe?: string) {
  if (process.env.NODE_ENV !== 'test' || process.env.NRI_FOG_PROFILE !== '1') return undefined;
  const sample = probe && /^[0-9a-f]{24}$/.test(probe) ? probe : undefined;
  const stages: Record<string, number> = {};
  let last = performance.now();
  const started = last;
  return {
    mark(stage: string) {
      const current = performance.now();
      stages[stage] = (stages[stage] ?? 0) + current - last;
      last = current;
    },
    finish(status: number, bytes: number, admission?: { accepted: Admission; released: Admission }) {
      console.info(JSON.stringify({
        kind: 'fog-profile', sample, status, bytes, totalMs: performance.now() - started,
        ...(sample && { rssBytes: process.memoryUsage.rss(), admission }), stagesMs: stages,
      }));
    },
  };
}
export type FogProfile = ReturnType<typeof createFogProfile>;
