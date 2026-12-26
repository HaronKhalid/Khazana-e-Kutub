import { defineConfig, devices } from "@playwright/test";

// Tests run against the production build, served under a repository base path.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: true,
  // One at a time: several WebKit instances at once crash on Windows.
  workers: 1,
  reporter: "list",
  use: { baseURL: "http://127.0.0.1:4329/repo-name/" },
  webServer: {
    command: "npx astro build --outDir dist-test && npx astro preview --outDir dist-test --port 4329 --host 127.0.0.1",
    env: { BASE_PATH: "/repo-name/" },
    url: "http://127.0.0.1:4329/repo-name/",
    timeout: 180_000,
    reuseExistingServer: false,
  },
  projects: [
    { name: "chromium-phone", use: { ...devices["Pixel 7"] } },
    { name: "webkit-phone", use: { ...devices["iPhone 14"] } },
    { name: "chromium-desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "webkit-desktop", use: { ...devices["Desktop Safari"], viewport: { width: 1440, height: 900 } } },
  ],
});
