import { defineConfig } from "@playwright/test";

// the service worker runs in production builds only, so this serves a build
export default defineConfig({
  testDir: "e2e",
  testMatch: /.*\.prod\.ts$/,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  use: { baseURL: "http://localhost:5199", channel: process.env.CI ? undefined : "chrome", trace: "retain-on-failure" },
  webServer: {
    command: "npm run demo:build && vite preview --config vite.demo.config.ts --port 5199 --strictPort",
    url: "http://localhost:5199",
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
