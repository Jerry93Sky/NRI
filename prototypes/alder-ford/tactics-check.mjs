import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true, hmr: false } });
try {
  const { actor, area, play, possible, adventurer, preset, routes, startBattle } =
    await server.ssrLoadModule('/tactics.ts');
  const at = (x, z = 0) => ({ x, z }),
    all = { free: () => true, line: () => true },
    wolf = (x) => preset('wolf', at(x));
  const make = (hero, ...enemies) => {
    let rolls = [19, 8, 7];
    return startBattle([adventurer(hero, at(0))], enemies, () => rolls.shift());
  };
  const run = (b, op, q, n = 2) => play(b, all, op, q, (size) => Math.min(size, n));
  const { validProfile, powers, armor, remaining, power } = await server.ssrLoadModule('/powers.ts');
  const road = routes(make(1, wolf(6)), all);
  for (const [x, z] of [
    [5, 0],
    [0, 5],
    [-5, 0],
    [0, -5],
    [5, 5],
  ]) {
    assert.deepEqual(
      road.get(x + ',' + z),
      Array.from({ length: 5 }, (_, i) => at(Math.sign(x) * (i + 1), Math.sign(z) * (i + 1))),
    );
  }
  const obstacle = routes(make(1, wolf(2)), all).get('4,0');
  assert.equal(obstacle.length, 4);
  assert.ok(!obstacle.some((p) => p.x === 2 && !p.z));
  const magic = make(0, wolf(3));
  const cast = (b, i, q, n = 2) =>
    play(b, all, 'power', q, (size) => Math.min(size, n), undefined, undefined, undefined, i);
  assert.ok(cast(magic, 0, at(12)));
  assert.equal(magic.actions, 1);
  assert.equal(cast(magic, 3, at(0)), undefined);
  assert.equal(armor(actor(magic)), 14);
  assert.ok(cast(magic, 3, at(0)));
  assert.equal(cast(magic, 0, at(3)), undefined);
  assert.equal(remaining(actor(magic), 0), 1);
  run(magic, 'end');
  assert.equal(routes(magic, all).size, 1);
  run(magic, 'end');
  assert.equal(magic.units[1].states.root, undefined);
  actor(magic).hp = 4;
  cast(magic, 2, at(0));
  assert.equal(actor(magic).hp, 8);
  run(magic, 'end');
  assert.equal(armor(magic.units[0]), 12);
  run(magic, 'end');
  assert.equal(possible(magic, 'power', 2), false);
  const burn = make(0, wolf(2));
  cast(burn, 1, at(2));
  run(burn, 'end');
  assert.equal(actor(burn).hp, 7);
  const saved = make(0, wolf(3));
  cast(saved, 0, at(3), 20);
  assert.equal(saved.units[1].hp, 8);
  assert.ok(!saved.units[1].states);
  const custom = make(1, wolf(1));
  actor(custom).profile = { notes: '', powers: [power('Яд', 'poison')] };
  assert.ok(validProfile(actor(custom).profile));
  assert.ok(!validProfile({ notes: '', powers: [{ ...powers(actor(custom))[0], die: 500 }] }));
  cast(custom, 0, at(1));
  run(custom, 'end');
  const rolls = [20, 2];
  play(custom, all, 'attack', at(0), () => rolls.shift());
  assert.equal(custom.units[0].hp, 28);
  console.log('Straight routes, detour, charges, saves, healing, poison, ward, roots and burning OK');
  const b = make(1, wolf(1), wolf(3));
  assert.equal(b.units[1].init, b.units[2].init);
  assert.equal(actor(b).name, 'Ян');
  assert.equal(routes(b, all).has('1,0'), false);
  run(b, 'walk', at(-2));
  assert.equal(b.pending.reactors[0], 1);
  assert.equal(actor(b).x, 0);
  assert.ok(run(b, 'end'));
  assert.equal(b.turn, 0);
  const restored = JSON.parse(JSON.stringify(b));
  run(restored, 'react', undefined, 20);
  assert.equal(restored.units[1].reaction, false);
  assert.equal(actor(restored).x, -2);
  assert.equal(restored.move, 20);
  run(restored, 'wind', undefined, 10);
  assert.equal(restored.bonus, false);
  assert.equal(restored.actions, 1);
  assert.equal(actor(restored).hp, 27);
  run(restored, 'surge');
  run(restored, 'dash');
  run(restored, 'dodge');
  assert.equal(restored.move, 50);
  assert.equal(restored.actions, 0);
  run(restored, 'end');
  assert.equal(actor(restored).reaction, true);
  run(b, 'skip');
  assert.equal(b.units[1].reaction, true);
  const safe = make(0, wolf(1));
  run(safe, 'withdraw');
  run(safe, 'walk', at(-1));
  assert.equal(safe.pending, undefined);
  const ambush = make(0, wolf(2));
  run(ambush, 'ready');
  run(ambush, 'end');
  run(ambush, 'walk', at(1));
  assert.equal(ambush.pending.prepared, true);
  run(ambush, 'react');
  assert.equal(ambush.units[0].reaction, false);
  const spell = make(0, wolf(2), wolf(3));
  assert.equal(area(at(0), at(3), 'shatter', all).length, 13);
  assert.ok(area(at(0), at(3), 'hands', all).every((p) => p.x > 0));
  assert.ok(play(spell, { ...all, line: () => false }, 'hands', at(3)));
  assert.equal(spell.actions, 1);
  run(spell, 'shatter', at(2));
  assert.deepEqual(
    spell.units.map((u) => u.hp),
    [14, 5, 5],
  );
  assert.equal(actor(spell).slots[1], 1);
  assert.equal(possible(spell, 'mist'), false);
  const quick = make(0, wolf(1));
  run(quick, 'mist', at(-2));
  assert.equal(quick.move, 30);
  assert.equal(quick.pending, undefined);
  assert.ok(!possible(quick, 'hands'));
  assert.ok(possible(quick, 'bolt'));
  run(quick, 'bolt', at(1), 20);
  assert.ok(quick.result);
  const shield = make(0, wolf(1));
  run(shield, 'walk', at(-1));
  run(shield, 'react', undefined, 10);
  assert.equal(shield.incoming.score, 14);
  assert.equal(actor(shield).x, 0);
  const against = structuredClone(shield);
  run(against, 'shield');
  assert.equal(actor(against).hp, 20);
  assert.equal(actor(against).x, -1);
  assert.equal(actor(against).slots[0], 3);
  assert.ok(!possible(against, 'mist'));
  run(against, 'end');
  run(against, 'end');
  assert.equal(actor(against).shield, false);
  run(shield, 'accept');
  assert.equal(actor(shield).hp, 12);
  const blur = make(0, wolf(1));
  run(blur, 'blur');
  run(blur, 'end');
  run(blur, 'attack', at(0), 11);
  run(blur, 'accept');
  assert.equal(blur.units[0].blur, 0);
  const prone = startBattle([adventurer(0, at(0)), adventurer(1, at(2))], [wolf(5)], () => 10);
  prone.units[2].hp = 0;
  prone.units[2].prone = true;
  run(prone, 'end');
  run(prone, 'end', undefined, 20);
  assert.equal(actor(prone).hp, 1);
  run(prone, 'stand');
  assert.equal(prone.move, 15);
  console.log(
    'Tactics OK · initiative, movement, opportunity and readied reactions, reload, withdrawal, surge, bonus, area and friendly fire, cover, teleport, critical and death saves',
  );
} finally {
  await server.close();
}
