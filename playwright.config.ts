import { defineConfig } from '@playwright/test';

const url = process.env['SHOTS_URL'] ?? 'http://localhost:4178/prismwatch-15/';

export default defineConfig({
  testDir: 'tests/shots',
  outputDir: 'test-results',
  fullyParallel: true,
  workers: 4,
  timeout: 45_000,
  use: { baseURL: url, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
  projects: [
    { name: 'chromium-540x960', use: { browserName: 'chromium', viewport: { width: 540, height: 960 }, launchOptions: { args: ['--use-angle=metal', '--ignore-gpu-blocklist'] } } },
    // The closest thing here to Safari on an iPhone.
    { name: 'webkit-iphone', use: { browserName: 'webkit', viewport: { width: 390, height: 844 } } },
  ],
  ...(process.env['SHOTS_URL'] ? {} : { webServer: { command: 'npx vite build --mode qa && npm run preview', url, reuseExistingServer: false } }),
});
