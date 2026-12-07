import { defineConfig } from '@playwright/test';
import main from './playwright.config';

if (process.env.NRI_FOG_PIXI !== '1') throw new Error('Enable NRI_FOG_PIXI on a dedicated local test API');
for (const address of [process.env.PLAYWRIGHT_BASE_URL, process.env.API_PROXY_TARGET]) {
  const url = new URL(address ?? '');
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port || ['35443', '35447'].includes(url.port)) {
    throw new Error('Use dedicated loopback ports for the fog profile');
  }
}

export default defineConfig({
  ...main,
  testDir: './profiles',
  timeout: 55 * 60_000,
  use: { ...main.use, trace: 'off', screenshot: 'off', video: 'off',
    ...(process.env.NRI_FOG_RENDERER === 'hardware' && {
      channel: 'chrome', launchOptions: { args: ['--use-angle=d3d11', '--enable-gpu'] },
    }) },
  webServer: {
    command: `node node_modules/vite/bin/vite.js preview --outDir ../../.data/fog-profile/web --host 127.0.0.1 --port ${new URL(process.env.PLAYWRIGHT_BASE_URL!).port} --strictPort`,
    url: process.env.PLAYWRIGHT_BASE_URL!,
    env: { ...process.env, API_PROXY_TARGET: process.env.API_PROXY_TARGET! },
    timeout: 60_000,
  },
});
