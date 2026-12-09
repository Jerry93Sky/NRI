const { spawn, fork } = require('node:child_process');
const { createWriteStream } = require('node:fs');
const { mkdir, readFile } = require('node:fs/promises');
const { once } = require('node:events');
const { join, resolve } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { parseEnv } = require('node:util');

const root = resolve(__dirname, '..');
const origin = 'http://127.0.0.1:4194';
const api = 'http://127.0.0.1:35495';

async function stop(process) {
  if (process.exitCode !== null || process.signalCode !== null) return;
  const closed = once(process, 'exit');
  process.kill();
  await closed;
}

async function ready(server, web) {
  for (let attempt = 0; attempt < 45; attempt++) {
    if (server.exitCode !== null || web.exitCode !== null) throw Error('Isolated process exited before readiness');
    try {
      const response = await fetch(origin + '/api/ready', { signal: AbortSignal.timeout(800) });
      if (response.ok && (await response.json()).status === 'ready') return;
    } catch { /* Wait for the isolated server to listen. */ }
    await delay(400);
  }
  throw Error('Isolated API did not become ready');
}

async function ensurePortAvailable(origin) {
  const { port } = new URL(origin);
  const listener = require('node:net').createServer();
  listener.listen(Number(port), '127.0.0.1');
  await once(listener, 'listening');
  await new Promise(resolve => listener.close(resolve));
}

async function main() {
  const [edition, envFile] = process.argv.slice(2);
  if (!['2014', '2024'].includes(edition) || !envFile) throw Error('Provide edition and a dedicated local test environment file');
  const settings = parseEnv(await readFile(envFile, 'utf8'));
  let database;
  try { database = new URL(settings.DATABASE_URL); } catch { throw Error('A valid local test database URL is required'); }
  if (settings.NODE_ENV !== 'test' || !['postgres:', 'postgresql:'].includes(database.protocol) || database.hostname !== '127.0.0.1' || !database.port || database.port === '5432') {
    throw Error('The environment must use NODE_ENV=test and a dedicated PostgreSQL listener on a non-default loopback port');
  }
  await Promise.all([ensurePortAvailable(origin), ensurePortAvailable(api)]);
  const output = join(root, '.data', 'rebuild-dnd-session', `${edition}-${Date.now()}`);
  await mkdir(output, { recursive: true });
  const env = { ...process.env, ...settings, HOST: '127.0.0.1', WEB_ORIGIN: origin, PORT: '35495', API_PROXY_TARGET: api, UPLOAD_DIR: join(output, 'uploads') };
  const start = (args, name, cwd = root) => {
    const process = spawn(processExec, args, { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const log = createWriteStream(join(output, `${name}.log`), { flags: 'a' });
    process.stdout.pipe(log, { end: false });
    process.stderr.pipe(log, { end: false });
    process.once('close', () => log.end());
    return process;
  };
  const processExec = process.execPath;
  const startApi = () => start(['apps/server/dist/index.js'], 'api');
  let server = startApi();
  const web = start(['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4194', '--strictPort'], 'web', join(root, 'apps', 'web'));
  console.log(`Session evidence: ${output}`);
  try {
    await ready(server, web);
    const journey = fork(join(__dirname, 'rebuild-dnd-session.cjs'), [edition, output], { cwd: root, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
    journey.on('message', async message => {
      if (!message.restart) return;
      try {
        await stop(server);
        await delay(2500);
        server = startApi();
        await ready(server, web);
        if (journey.connected) journey.send({ restarted: true });
      } catch (error) {
        if (journey.connected) journey.send({ error: error.message });
      }
    });
    const [exitCode] = await once(journey, 'exit');
    process.exitCode = exitCode ?? 1;
  } finally {
    await Promise.all([stop(web), stop(server)]);
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
