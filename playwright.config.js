import { defineConfig } from "@playwright/test";
import process from "node:process";

export default defineConfig({
  testDir: "./browser-tests",
  timeout: 30000,
  workers: 1,
  fullyParallel: false,
  use: { baseURL: "http://127.0.0.1:5180", viewport: { width: 1440, height: 1000 },
    channel: process.platform === "win32" ? "msedge" : undefined, trace: "retain-on-failure" },
  webServer: { command: "npm run dev -- --host 127.0.0.1 --port 5180 --strictPort", url: "http://127.0.0.1:5180", reuseExistingServer: !process.env.CI },
});
