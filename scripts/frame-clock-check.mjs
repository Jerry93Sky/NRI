import assert from 'node:assert/strict';
import { frameClock, framePressure } from '../prototypes/alder-ford/frame-clock.ts';
for (const hz of [60, 75, 120, 144, 165, 240, 0]) {
  const c = frameClock(),
    frames = [];
  let t = 0;
  for (let i = 0; t < 10000 - 0.01; i++) {
    if (c.tick(t, 30)) frames.push(t);
    t += hz ? 1000 / hz : [7, 15, 12, 8, 21, 6, 9][i % 7];
  }
  assert.ok(Math.abs(frames.length - 300) <= 1, String(hz) + ' ' + frames.length);
  frames.forEach((v, i) => assert.ok(Math.abs(v - (i * 1000) / 30) < 22));
  const legacy =
    hz === 75
      ? Array.from({ length: 750 }, (_, i) => (i * 1000) / 75).reduce((a, v) => {
          if (v - (a.at(-1) ?? -Infinity) >= 1000 / 30 - 1) a.push(v);
          return a;
        }, [])
      : null;
  if (legacy) assert.equal(legacy.length, 250);
  console.log(hz || 'variable', frames.length / 10);
}
const c = frameClock();
for (const t of [0, 70, 1000, 30000]) {
  assert.ok(c.tick(t, 30));
  assert.equal(c.tick(t + 1, 30), false);
}
c.reset();
assert.ok(c.tick(30001, 30));
assert.equal(c.tick(30001, 30), false);
assert.ok(c.tick(30004, 60));
assert.equal(c.tick(30010, 60), false);

const budget=framePressure();
for(const gap of [0,32,420,32,35,59,1600,38])assert.equal(budget.sample(gap),0);
for(let i=0;i<4;i++)assert.equal(budget.sample(70),0);
assert.equal(budget.sample(70),1);
for(let i=0;i<5;i++)budget.sample(80);
assert.equal(budget.sample(34),2);
for(let i=0;i<120;i++)budget.sample(34);
assert.equal(budget.sample(34),1);
for(let i=0;i<120;i++)budget.sample(34);
assert.equal(budget.sample(34),0);
for(let i=0;i<5;i++)budget.sample(435);
assert.equal(budget.sample(50),2);
budget.reset();
assert.equal(budget.sample(33),0);
