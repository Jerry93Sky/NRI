// Deterministic local checks for the optional encounter. No campaign or remote API.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true, hmr: false } });
try {
  const { begin, clear, resolve, recover, tracks } = await server.ssrLoadModule('/encounter.ts');
  const { key } = await server.ssrLoadModule('/world.ts');
  const p = (x, z = 0) => ({ x, z });
  const party = [p(0), p(1, 1)];
  const lamp = { ...p(1, -1), kind: 'lamp', side: false };
  const board = {
    map: [lamp],
    party,
    present: [true, true],
    pass: () => true,
    open: new Set(),
    dark: new Set(),
  };
  const foe = tracks(board, 0);
  assert.deepEqual(foe, p(2));
  const door = { ...p(1), kind: 'door', side: true };
  board.map.push(door);
  assert.equal(clear(board, p(0), p(2)), false);
  assert.equal(clear(board, p(0), p(1, 1)), false);
  const state = begin(foe, 0);
  const effects = [];
  const play = (f, a, roll = () => 1) => resolve(f, board, a, (e) => effects.push(e), undefined, roll);
  assert.ok(play(state, 'ice'));
  assert.deepEqual(state, begin(foe, 0));
  board.open.add(key(door));
  assert.equal(clear(board, p(0), p(2)), true);
  assert.ok(play(state, 'strike'));
  assert.ok(play(state, 'heal'));
  play(state, 'flare');
  assert.equal(state.life, 12);
  assert.equal(board.dark.size, 1);
  assert.ok(play(state, 'flare'));
  play(state, 'guard');
  assert.equal(state.round, 2);
  assert.deepEqual(state.foe, p(2));
  play(state, 'ice');
  play(state, 'calm', () => 7);
  assert.ok(state.result.includes('успокоился'));
  assert.deepEqual(recover(structuredClone(state), board, 1), state);
  assert.equal(recover({ ...state, hp: [-1, 4] }, board, 1), undefined);
  const f = begin(p(2), 0);
  play(f, 'guard');
  play(f, 'guard', (n) => n);
  assert.deepEqual(f.foe, p(1));
  assert.equal(f.hp[0], 4);
  play(f, 'heal', (n) => n);
  assert.equal(f.hp[0], 12);
  play(f, 'strike', (n) => n);
  assert.ok(f.result.includes('повержен'));
  assert.deepEqual(
    effects.map((e) => e.kind),
    ['flare', 'guard', 'ice', 'calm', 'guard', 'guard', 'run', 'bite', 'heal', 'strike'],
  );
  const solo = begin(p(1), 0);
  board.present[1] = false;
  play(solo, 'guard', (n) => n);
  play(solo, 'guard', (n) => n);
  assert.ok(solo.result.includes('выбыла'));
  console.log(
    'Encounter OK · walls, resource limits, flare, calm, turns, pursuit, healing, critical hit, defeat and recovery',
  );
} finally {
  await server.close();
}
