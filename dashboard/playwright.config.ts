import { defineConfig, devices } from "@playwright/test";

/**
 * Abnahme gegen den laufenden Compose-Stack (`docker compose --profile ui up -d`).
 * Zugang und Schluessel liest `e2e/hilfen.ts` aus der .env im Repo-Wurzelverzeichnis.
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env["E2E_BASE_URL"] ?? "http://localhost:8090",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "anmeldung", testMatch: /anmelden\.setup\.ts/, use: { viewport: { width: 1440, height: 1000 } } },
    {
      name: "breit",
      dependencies: ["anmeldung"],
      testIgnore: /anmelden\.setup\.ts/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 }, storageState: "e2e/.sitzung.json" },
    },
    {
      name: "schmal",
      dependencies: ["anmeldung"],
      testMatch: /seiten\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, storageState: "e2e/.sitzung.json" },
    },
  ],
});
