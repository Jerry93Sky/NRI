// Isolated test runs only. Never return private scene timing or identifiers to HTTP clients.
export function createFogProfile() {
  if (process.env.NODE_ENV !== 'test' || process.env.NRI_FOG_PROFILE !== '1') return undefined;
  const stages: Record<string, number> = {};
  let last = performance.now();
  return {
    mark(stage: string) {
      const current = performance.now();
      stages[stage] = (stages[stage] ?? 0) + current - last;
      last = current;
    },
    finish() { console.info(JSON.stringify({ kind: 'fog-profile', stagesMs: stages })); },
  };
}
export type FogProfile = ReturnType<typeof createFogProfile>;
