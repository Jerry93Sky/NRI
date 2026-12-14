// Compare paired --low or --intel directories. Only aggregate values leave the raw profiles.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const [before, after, samples] = process.argv.slice(2);
assert.ok(before && after, 'node scripts/ford-compare.mjs BEFORE AFTER [samples.jsonl]');
const read = (file) =>
  readFileSync(file, 'utf8')
    .replace(/^\uFEFF/, '')
    .trim();
const ram = samples
  ? read(samples)
      .split(/\r?\n/)
      .map((x) => JSON.parse(x))
  : [];
const median = (values) => values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)];
const runs = [before, after].map((dir) =>
  [1, 2, 3].map((i) => {
    const file = join(dir, 'low-' + i);
    const data = JSON.parse(read(file + '.json'));
    const meta = JSON.parse(read(file + '.meta.json'));
    assert.ok(!data.losses && !data.interrupted && !data.errors.length && !meta.errors.length);
    return { ...data, ram: ram.filter((s) => meta.start <= s.t && s.t <= meta.end).map((s) => s.chromeMB) };
  }),
);
const reference = runs[0][0];
for (const r of runs.flat()) {
  assert.equal(r.device.gpu, reference.device.gpu);
  assert.deepEqual(r.settings, reference.settings);
  assert.deepEqual(
    r.rows.map((x) => [x.name, x.size]),
    reference.rows.map((x) => [x.name, x.size]),
  );
}
for (const group of runs) {
  console.log('| Сцена | FPS | P50 | P95 | P99 | Max | >50/100/250 | Draw | Модели |');
  console.log('|---|---:|---:|---:|---:|---:|---:|---:|---:|');
  reference.rows.forEach(({ name }, i) => {
    const rows = group.map((r) => r.rows[i]);
    const m = (fn) => median(rows.map(fn));
    const frame = ['median', 'p95', 'p99', 'max'].map((k) => m((r) => r.frameMs[k]));
    const slow = [50, 100, 250].map((t) => m((r) => r.intervals.filter((x) => x > t).length));
    console.log(
      '| ' +
        [name, m((r) => r.fps), ...frame, slow.join('/'), m((r) => r.draws.median), m((r) => r.models)].join(
          ' | ',
        ) +
        ' |',
    );
  });
  console.log();
  for (const key of ['initialMs', 'turn', 'enter', 'enterAgain']) {
    const values = group.map((r) => r.interactions[key] ?? r[key]);
    console.log(key, values.join('/'), median(values));
  }
  const memory = group.flatMap((r) => r.ram);
  if (memory.length) console.log('Chrome MB', memory.length, median(memory), Math.max(...memory));
  console.log('worst', Math.max(...group.flatMap((r) => r.rows.map((row) => row.frameMs.max))));
}
