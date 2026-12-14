import { build, preview } from '../alder-ford/node_modules/vite/dist/node/index.js';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('.', import.meta.url));
const options = {
  root,
  configFile: false,
  build: { target: 'esnext', outDir: '../../.data/player-creator', emptyOutDir: false },
  preview: { host: '127.0.0.1', port: 4196, strictPort: true },
};
await build(options);
const server = await preview(options);
server.printUrls();
