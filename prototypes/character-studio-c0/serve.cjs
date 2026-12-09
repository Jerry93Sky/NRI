const { createServer } = require('node:http');
const { createReadStream } = require('node:fs');
const { join } = require('node:path');

const port = Number(process.env.EVERDOOR_C0_PORT || 4190);
const files = new Map([
  ['/character-studio-c0/', [join(__dirname, 'index.html'), 'text/html; charset=utf-8']],
  ['/character-studio-c0/studio.css', [join(__dirname, 'studio.css'), 'text/css; charset=utf-8']],
  ['/character-studio-c0/studio.js', [join(__dirname, 'studio.js'), 'text/javascript; charset=utf-8']],
  ['/character-studio-c0/data.js', [join(__dirname, 'data.js'), 'text/javascript; charset=utf-8']],
  ['/rebuild-r1/art/mira.webp', [join(__dirname, '..', 'rebuild-r1', 'art', 'mira.webp'), 'image/webp']],
  ['/rebuild-r1/art/greyhaven.webp', [join(__dirname, '..', 'rebuild-r1', 'art', 'greyhaven.webp'), 'image/webp']],
]);
const server = createServer((request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  if (pathname === '/' || pathname === '/character-studio-c0') {
    response.writeHead(302, { Location: '/character-studio-c0/' }).end();
    return;
  }
  const entry = files.get(pathname);
  if (request.method !== 'GET' || !entry) {
    response.writeHead(404).end();
    return;
  }
  const [file, type] = entry;
  const read = createReadStream(file);
  read.once('error', () => response.writeHead(404).end());
  read.once('open', () => {
    response.writeHead(200, {
      'Content-Type': type,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; base-uri 'none'; form-action 'none'",
    });
    read.pipe(response);
  });
});
server.listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${server.address().port}/character-studio-c0/`));
