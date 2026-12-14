import { defineConfig, devices } from "@playwright/test";

// Runs against the production build (`npm run build`), served the way the phone gets it.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  outputDir: "test-results",
  use: { baseURL: "http://127.0.0.1:5181/", trace: "retain-on-failure", screenshot: "only-on-failure" },
  webServer: { command: "npx vite preview --port 5181 --strictPort --host 127.0.0.1", url: "http://127.0.0.1:5181/", reuseExistingServer: true },
  projects: [
    { name: "safari-iphone", use: { ...devices["iPhone 15"] } },
    { name: "chrome-phone", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
  ],
});
