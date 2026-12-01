import { defineConfig, devices } from "@playwright/test";

import { NEWS_API_KEY, NEWS_API_URL, NEWS_PORT } from "./e2e/helpers";

const port = Number(process.env.E2E_PORT) || 3100;
// Off by default: a server already running may point at a real news backend.
const reuseApp = process.env.E2E_REUSE_SERVER === "1";

export default defineConfig({
  testDir: "./e2e",
  // `next dev` compiles each route on its first request; do that once up front so
  // specs never race a cold compile (see e2e/global-setup.ts).
  globalSetup: "./e2e/global-setup.ts",
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "on-first-retry",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    {
      // Every screen has a phone design, so every spec runs on a phone too.
      name: "mobile",
      use: { ...devices["Pixel 7"] },
    },
  ],
  webServer: [
    {
      // The news service the feed reads from; first, so it is up for the app.
      command: "node e2e/fake-news-api.mjs",
      url: `${NEWS_API_URL}/readyz`,
      env: { E2E_NEWS_PORT: String(NEWS_PORT), E2E_NEWS_KEY: NEWS_API_KEY },
      reuseExistingServer: false,
    },
    {
      command: `pnpm dev --port ${port}`,
      url: `http://localhost:${port}`,
      env: {
        E2E_FAKE_ONBOARDING: "1",
        E2E_FAKE_AUTH: "1",
        E2E_FAKE_FEED: "1",
        E2E_FAKE_SETTINGS: "1",
        E2E_FAKE_WATCHLIST: "1",
        // These win over .env.local, so a server started here never reaches a
        // real news service.
        NEWS_API_URL,
        NEWS_API_KEY,
      },
      reuseExistingServer: reuseApp,
      timeout: 120_000,
    },
  ],
});
