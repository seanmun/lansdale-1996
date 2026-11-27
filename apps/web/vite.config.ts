import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  // Read .env from the repo root, next to .env.example.
  envDir: "../..",
  server: { port: 5173, strictPort: true, host: true },
  test: { include: ["src/**/*.test.ts"] },
});
