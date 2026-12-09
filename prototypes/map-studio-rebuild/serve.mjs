import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { isMaterialFile } from './materials.mjs';

const types = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8', webp: 'image/webp' };

export function prototypeServer() {
  return createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'");
    if (!['GET', 'HEAD'].includes(request.method)) { response.writeHead(405, { Allow: 'GET, HEAD' }).end(); return; }
    try {
      const path = new URL(request.url, 'http://127.0.0.1').pathname;
      const file = path === '/' ? 'index.html' : path.slice(1);
      const versionedMaterial = isMaterialFile(file);
      if (!versionedMaterial && !/^(?:index\.html|studio\.css|(?:studio|building|render|materials)\.mjs|art\/materials\/manifest\.json|art\/(?:forest-road|forest-clearing|dungeon|village|tavern)\.webp)$/u.test(file)) {
        response.writeHead(404).end(); return;
      }
      const content = await readFile(new URL(file, import.meta.url));
      const type = types[file.split('.').at(-1)];
      if (versionedMaterial) response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      response.writeHead(200, { 'Content-Type': type, 'Content-Length': content.length });
      response.end(request.method === 'HEAD' ? undefined : content);
    } catch (reason) {
      response.writeHead(reason.code === 'ENOENT' ? 404 : 400).end();
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.argv[2] ?? 4176);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new RangeError('Choose a local port between 1024 and 65535.');
  prototypeServer().listen(port, '127.0.0.1', () => { console.log(`http://127.0.0.1:${port}/`); });
}
