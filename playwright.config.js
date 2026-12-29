// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PORT || 4173);

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}/`,
    trace: "retain-on-failure",
    // Each test that needs the service worker opts in; elsewhere a worker
    // left over from a previous page would serve stale files.
    serviceWorkers: "block",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: {
          // Sound starts on page load in some tests, before any gesture.
          args: ["--autoplay-policy=no-user-gesture-required"],
        },
      },
    },
    {
      // Every iPad and iPhone browser is WebKit, which picks its own colours for some controls.
      name: "webkit",
      testMatch: "contrast.spec.js",
      use: { ...devices["Desktop Safari"] },
    },
  ],
  webServer: {
    command: `node scripts/serve.mjs ${PORT}`,
    url: `http://127.0.0.1:${PORT}/`,
    // A server already on the port may be serving another checkout.
    reuseExistingServer: false,
  },
});
