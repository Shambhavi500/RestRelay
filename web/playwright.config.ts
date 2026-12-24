import { defineConfig } from "@playwright/test";

// Each worker starts its own server, store and reviewer secret. See e2e/demo.ts.
export default defineConfig({
  testDir: "e2e",
  workers: 6,
  fullyParallel: true,
  timeout: 20_000,
  reporter: "list",
  use: { actionTimeout: 4_000, browserName: "chromium", locale: "en-GB", viewport: { width: 1280, height: 900 } },
});
