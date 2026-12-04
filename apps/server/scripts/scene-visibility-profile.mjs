import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { projectPlayerScene } from '../dist/modules/visibility/projection.js';

const dimensions = { sceneWidth: 4096, sceneHeight: 4096, gridSize: 32 };
const samples = 32;
const warmups = 8;
const viewers = ['east', 'west'];
const percentile = (times, rank) => Number([...times].sort((a, b) => a - b)[Math.ceil(rank * times.length) - 1].toFixed(3));

function row(id, x, y, ownerUserId = null, visionRadius = 0) {
  return { id, x, y, ownerUserId, visionRadius, hidden: false, deletedAt: null, width: 1, height: 1, rotation: 0 };
}

for (const size of [100, 500, 2000]) {
  const blockers = Array.from({ length: size - 1 }, (_, index) => {
    const x = 192 + index * 73 % 3700;
    const y = 160 + index * 137 % 3700;
    return { id: String(index), kind: index % 5 === 0 ? 'DOOR' : 'WALL', doorState: index % 5 === 0 ? 'CLOSED' : null,
      visibility: index % 4 === 0 ? 'SECRET' : 'STANDARD', blocksVision: true, start: { x, y }, end: { x: x + 24, y: y + 32 } };
  });
  blockers.push({ id: 'central', kind: 'DOOR', doorState: 'OPEN', visibility: 'STANDARD', blocksVision: true,
    start: { x: 2048, y: 1984 }, end: { x: 2048, y: 2112 } });
  const tokens = Array.from({ length: 60 }, (_, index) => row('token-' + index, 3 + index * 17 % 120, 4 + index * 37 % 119));
  const objects = Array.from({ length: 90 }, (_, index) => ({ id: 'object-' + index, visible: true, deletedAt: null,
    x: 32 + index * 197 % 3900, y: 32 + index * 313 % 3900, width: 32, height: 20, rotation: index * 15 }));
  for (const perPlayer of [1, 4, 8]) {
    const sources = viewers.flatMap((viewer, side) => Array.from({ length: perPlayer }, (_, index) =>
      row(viewer + index, 50 + side * 20 + index * 3, 64 - index * 4, viewer, 36)));
    const input = { ...dimensions, enabled: true, sourceTokens: sources, tokens: [...tokens, ...sources], objects, blockers };
    const times = [];
    let visible;
    for (let index = 0; index < samples + warmups; index++) {
      blockers.at(-1).doorState = index % 2 === 0 ? 'OPEN' : 'CLOSED';
      const start = performance.now();
      const projections = viewers.map((viewerUserId) => projectPlayerScene({ ...input, viewerUserId }));
      const elapsed = performance.now() - start;
      assert.equal(projections[0].tokenIds.has('east0'), true);
      assert.equal(projections[1].tokenIds.has('west0'), true);
      if (index >= warmups) times.push(elapsed);
      visible = projections.map((item) => [item.tokenIds.size, item.objectIds.size]);
    }
    console.log(JSON.stringify({ obstacles: size, sourcesPerPlayer: perPlayer, tokens: input.tokens.length,
      objects: objects.length, viewers: viewers.length, samples, p50Ms: percentile(times, 0.5), p95Ms: percentile(times, 0.95),
      visibleAtLastSample: visible }));
  }
}
