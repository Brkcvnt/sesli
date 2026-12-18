import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  timeout: 30510,
  use: {
    baseURL: "http://localhost:3051",
    launchOptions: {
      args: [
        "--auto-select-desktop-capture-source=Entire screen",
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
      ],
    },
  },
  webServer: {
    env: { PORT: "3051", DB_FILE: ":memory:" },
    command: "node server.js",
    url: "http://localhost:3051",
    reuseExistingServer: !process.env.CI,
  },
});
