import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 90000,
  use: {
    baseURL: "http://127.0.0.1:4186",
    ...(process.env.PLAYWRIGHT_CHANNEL
      ? { channel: process.env.PLAYWRIGHT_CHANNEL }
      : {}),
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "node ../backend/dist/server.js",
      port: 3186,
      env: { PORT: "3186", CORS_ORIGIN: "http://127.0.0.1:4186" },
    },
    {
      command: "npm run preview -- --host 127.0.0.1 --port 4186 --strictPort",
      url: "http://127.0.0.1:4186",
      env: { API_TARGET: "http://127.0.0.1:3186" },
    },
  ],
});
