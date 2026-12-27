import { defineConfig, devices } from "@playwright/test";

// Tests run against the production build, served under a repository base path.
// Parallel work can run tests side by side with its own PORT and output folder.
const port = Number(process.env.PORT ?? 4329);
const out = process.env.OUT_DIR ?? "dist-test";
const url = `http://127.0.0.1:${port}/repo-name/`;

export default defineConfig({
  outputDir: process.env.OUT_DIR ? `test-results/${out}` : "test-results",
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: true,
  // One at a time: several WebKit instances at once crash on Windows.
  workers: 1,
  reporter: "list",
  use: { baseURL: url },
  webServer: {
    command: `npx astro build --outDir ${out} && npx astro preview --outDir ${out} --port ${port} --host 127.0.0.1`,
    env: { BASE_PATH: "/repo-name/" },
    url,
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
