import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  timeout: 30510,
  use: {
    baseURL: "http://localhost:3052",
    launchOptions: {
      args: [
        "--auto-select-desktop-capture-source=Entire screen",
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
      ],
    },
  },
  webServer: {
    env: { PORT: "3052", DB_FILE: ":memory:", CI: "1" },
    command: "node server.js",
    url: "http://localhost:3052",
    reuseExistingServer: !process.env.CI,
  },
});
