import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const api = ["/health", "/scenario", "/destinations", "/plan", "/suggest", "/messages", "/session", "/review", "/draft"];

export default defineConfig({
  plugins: [react()],
  build: { assetsInlineLimit: 0 },
  server: {
    host: "127.0.0.1",
    // For development, set RESTRELAY_ORIGIN=http://127.0.0.1:5173 on the server.
    proxy: Object.fromEntries(api.map((path) => [path, "http://127.0.0.1:8080"])),
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.tsx"],
    setupFiles: ["src/test-setup.ts"],
    restoreMocks: true,
  },
});
