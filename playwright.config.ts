import { defineConfig } from "@playwright/test";

// .e2e.ts keeps these out of vitest's *.test/*.spec pattern
export default defineConfig({
  testDir: "e2e",
  testMatch: /.*\.e2e\.ts$/,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  // ponytail: system Chrome locally; CI installs Chromium
  use: { baseURL: "http://localhost:5183", channel: process.env.CI ? undefined : "chrome", trace: "retain-on-failure" },
  // a phone too: the panel folds there, and phone screen readers swipe rather than arrow
  projects: [
    { name: "desktop" },
    { name: "phone", use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 } },
  ],
  webServer: { command: "npm run demo", url: "http://localhost:5183", reuseExistingServer: true, timeout: 60_000 },
});
