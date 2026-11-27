import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 120_000,
  workers: 1,
  // Four software-rendered WebGL pages share one CPU here, so pages can be slow to answer.
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:5173",
    viewport: { width: 800, height: 500 },
    // Software WebGL so the test runs on machines and CI without a GPU.
    launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] },
  },
  // Starts the real server and client; reuses them if `pnpm dev` is already running.
  webServer: {
    command: "pnpm --dir ../.. dev",
    url: "http://localhost:5173",
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
