import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';

const [browserReport, serverLog, output] = process.argv.slice(2);
assert.ok(browserReport && serverLog && output, 'Pass the browser report, isolated API log and summary output paths');

const browser = JSON.parse(await readFile(browserReport, 'utf8'));
const allowedIds = new Set(browser.results.flatMap(event => [...event.samples, ...(event.incomplete ?? [])]
  .flatMap(sample => sample.probes.map(probe => probe.sample))));
const profiles = new Map();
const httpStatusCounts = {};
for (const line of (await readFile(serverLog, 'utf8')).split(/\r?\n/)) {
  if (line.startsWith('{') && line.includes('"msg":"Request completed"')) {
    const request = JSON.parse(line);
    if (Number.isInteger(request.statusCode)) {
      httpStatusCounts[request.statusCode] = (httpStatusCounts[request.statusCode] ?? 0) + 1;
    }
  }
  if (!line.startsWith('{"kind":"fog-profile"')) continue;
  const profile = JSON.parse(line);
  if (allowedIds.has(profile.sample)) profiles.set(profile.sample, profile);
}

function summarize(values) {
  const sorted = values.filter(Number.isFinite).toSorted((a, b) => a - b);
  if (!sorted.length) return null;
  const position = fraction => Math.round(sorted[Math.ceil(sorted.length * fraction) - 1] * 10) / 10;
  return { count: sorted.length, p50: position(.5), p95: position(.95), p99: position(.99), max: position(1) };
}

function collect(records) {
  const fields = new Set(records.flatMap(Object.keys));
  return Object.fromEntries([...fields].sort().map(key => [key, summarize(records.map(record => record[key]))]));
}

const samples = browser.results.flatMap(event => event.samples);
const success = samples.flatMap(sample => {
  const profile = profiles.get(sample.sample);
  if (profile?.status !== 200) return [];
  return [{ sample, profile }];
});
const server = success.map(({ profile }) => profile);
const memory = server.map(profile => profile.rssBytes).filter(Number.isFinite);
const admission = server.flatMap(profile => profile.admission ? [profile.admission] : []);
const completeEvents = browser.results.filter(event => !event.failed && !event.missing.length);
const statuses = {};
for (const profile of profiles.values()) statuses[profile.status] = (statuses[profile.status] ?? 0) + 1;

const summary = {
  scenario: browser.scenario ?? 'greyhaven-fog-pixi-2048-v1',
  environment: browser.environment,
  transport: browser.transport ?? 'raster',
  players: browser.players,
  load: browser.load,
  intervalMs: browser.intervalMs,
  events: browser.events,
  elapsedMs: browser.elapsedMs,
  completedViewerSamples: samples.length,
  incompleteEvents: browser.failures,
  matchedServerResponses: success.length,
  serverStatusCounts: statuses,
  httpStatusCounts,
  serverCancellationCount: statuses[499] ?? 0,
  browserAbortedRequests: browser.abortedRequests,
  receivedFogBytes: browser.byteCount,
  ...(browser.traffic && { traffic: browser.traffic }),
  coldRequestToNextFrameMs: summarize(browser.coldFrames.map(frame => frame.requestToNextFrame)),
  reconnectNavigationToNextFrameMs: summarize((browser.reconnectFrames ?? []).map(frame => frame.navigationToNextFrameMs)),
  eventToPixiRenderMs: summarize(completeEvents.map(event => Math.max(...event.samples.map(sample => sample.ms.toPixiRender)))),
  eventToNextFrameMs: summarize(completeEvents.map(event => Math.max(...event.samples.map(sample => sample.ms.toNextFrame)))),
  stageMs: {
    browser: collect(samples.map(sample => sample.ms)),
    server: collect(server.map(profile => profile.stagesMs)),
    serverTotal: summarize(server.map(profile => profile.totalMs)),
    outsideServerProfileToHeaders: summarize(success.map(({ sample, profile }) => sample.ms.requestToHeaders - profile.totalMs)),
  },
  serverRssBytes: memory.length ? { first: memory[0], last: memory.at(-1), max: Math.max(...memory) } : null,
  admission: admission.length ? {
    maxQueued: Math.max(...admission.map(({ accepted, released }) => Math.max(accepted.queued, released.queued))),
    maxActive: Math.max(...admission.map(({ released }) => released.peakActive)),
    lastQueued: admission.at(-1).released.queued,
  } : null,
  workloads: Object.fromEntries([...new Set(browser.results.map(event => event.event))].map(kind => [kind,
    collect(browser.results.filter(event => event.event === kind).flatMap(event => event.samples.map(sample => sample.ms))),
  ])),
};
await writeFile(output, JSON.stringify(summary, null, 2) + '\n');
assert.equal(success.length, samples.length, 'At least one completed frame was missing its matching server profile');
