import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.e2e.mjs', // not *.spec.*: the main site's vitest would pick those up
  timeout: 300_000,
  expect: { timeout: 15_000 },
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  outputDir: 'test-results',
  use: {
    baseURL: 'http://localhost:4173',
    // Same-machine WebRTC: let Chrome hand out real local candidates instead of mDNS names.
    launchOptions: { args: ['--disable-features=WebRtcHideLocalIpsWithMdns', '--autoplay-policy=no-user-gesture-required'] },
  },
  webServer: {
    command: 'node tests/servers.mjs',
    url: 'http://localhost:4173/host.html',
    reuseExistingServer: true,
    timeout: 30_000,
  },
});
