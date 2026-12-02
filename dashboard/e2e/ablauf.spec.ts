import { expect, test } from "@playwright/test";
import { ENV, KONTEXT, geladen } from "./hilfen.js";

/**
 * Der eigentliche Zweck des Dashboards, gegen den echten lokalen Connector (Selbsttest):
 * Katalog abrufen, verhandeln, Daten ansehen, Transfer mit Typwahl, Transferaktionen.
 *
 * Hinterlaesst eine weitere Verhandlung samt Vertrag und Transfers in der lokalen
 * Datenbank; Vertraege lassen sich in EDC nicht loeschen. Die Transfers, die dieser Test
 * startet, beendet er am Schluss wieder.
 */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    // Nur einen leeren Speicher fuellen: das Skript laeuft bei jeder Navigation erneut.
    if (localStorage.getItem("fx-einstellungen") === null) {
      localStorage.setItem("fx-einstellungen", JSON.stringify({ sprache: "de", erscheinung: "hell", pruefintervall: 30 }));
    }
  });
});

/*
 * Jeder Transfer, der waehrend dieses Laufs gestartet wurde, wird am Ende beendet, auch
 * nach einem roten Test. Sonst stehen nach jedem Lauf offene Pull-Transfers herum (beim
 * Bau dieser Suite waren es sieben). Vertraege und Verhandlungen bleiben; EDC loescht sie nicht.
 */
const laufStart = Date.now();
test.afterAll(async ({ playwright }) => {
  const api = await playwright.request.newContext({
    baseURL: process.env["E2E_BASE_URL"] ?? "http://localhost:8090",
    storageState: "e2e/.sitzung.json",
  });
  const r = await api.post("/api/c/standard/management/v3/transferprocesses/request", {
    data: { "@context": KONTEXT, "@type": "QuerySpec", limit: 1000, filterExpression: [{ operandLeft: "type", operator: "=", operandRight: "CONSUMER" }] },
  });
  const liste = (await r.json()) as { "@id": string; state: string; stateTimestamp: number }[];
  for (const tp of liste.filter((x) => x.stateTimestamp >= laufStart && !["TERMINATED", "COMPLETED", "DEPROVISIONED"].includes(x.state))) {
    await api.post(`/api/c/standard/management/v3/transferprocesses/${tp["@id"]}/terminate`, {
      data: { "@context": KONTEXT, "@type": "TerminateTransfer", reason: "e2e cleanup" },
    });
  }
  await api.dispose();
});

test("Katalog an sich selbst, Verhandlung bis zum Vertrag, Daten ansehen", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/katalog");
  await page.locator("input[name=did]").fill(ENV["PARTICIPANT_ID"] ?? "");
  await page.locator("input[name=adresse]").fill("http://fx-gateway:8080/api/v1/dsp/2025-1");
  await page.getByRole("button", { name: "Katalog abrufen" }).click();
  await expect(page.getByText(/von \d+ Angeboten/)).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("main tbody tr")).toHaveCount(6);
  await expect(page.locator("main")).toContainText("Testasset Factory-X");
  await expect(page.locator("main")).toContainText("HttpData-PULL");

  // Die Abfrage steht danach in der Schnellwahl.
  await expect(page.getByRole("button", { name: /participant-g-01 · fx-gateway:8080/ })).toBeVisible();

  const zeile = page.locator("main tbody tr", { hasText: "fx-testasset-1" });
  await zeile.getByRole("button", { name: "Verhandeln" }).click();
  const fenster = page.getByRole("dialog");
  await expect(fenster).toContainText("Erlaubt: use");
  await fenster.getByRole("button", { name: "Verhandlung starten" }).click();
  await expect(fenster.getByText("Vertrag abgeschlossen.").first()).toBeVisible({ timeout: 90_000 });
  await fenster.getByRole("link", { name: "Zum Vertrag" }).click();

  await expect(page).toHaveURL(/\/vertraege\/[0-9a-f-]+$/);
  await expect(page.locator("main")).toContainText("Erlaubt: use");
  await page.getByRole("button", { name: "Daten ansehen" }).click();
  const daten = page.getByRole("dialog");
  await expect(daten.getByText(/application\/json/)).toBeVisible({ timeout: 90_000 });
  await expect(daten).toContainText('"userId"');
  // Herunterladen liefert dieselben Daten.
  const [datei] = await Promise.all([page.waitForEvent("download"), daten.getByRole("button", { name: "Herunterladen" }).first().click()]);
  expect(datei.suggestedFilename()).toMatch(/fx-testasset-1\.json$/);
});

test("Transfer mit Typwahl bis READY, Daten ansehen, dann beenden", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/vertraege");
  await geladen(page);
  const zeile = page.locator("main tbody tr").first();
  await expect(zeile).toContainText(/Bereit zum Abruf|Noch kein Transfer|Abgeschlossen|Beendet|Läuft/, { timeout: 60_000 });
  await zeile.getByRole("button", { name: "Transfer" }).click();
  const fenster = page.getByRole("dialog");
  const art = fenster.getByRole("combobox").first();
  await expect(art).toHaveValue("HttpData-PULL", { timeout: 60_000 });
  // Bei einer Push-Art erscheint das Zielformular.
  await art.selectOption("HttpData-PUSH");
  await expect(fenster.getByText("Ziel-Datenadresse")).toBeVisible();
  await art.selectOption("HttpData-PULL");
  await fenster.getByRole("button", { name: "Transfer starten" }).click();
  await expect(fenster.getByText("READY")).toBeVisible();
  await expect(fenster.getByRole("button", { name: "Daten ansehen" })).toBeVisible({ timeout: 60_000 });
  const tid = (await fenster.locator("code").last().innerText()).trim();
  await fenster.getByRole("button", { name: "Daten ansehen" }).click();
  await expect(page.getByRole("dialog")).toContainText('"userId"', { timeout: 60_000 });
  await page.keyboard.press("Escape");

  // Der neue Transfer steht in der Liste und laesst sich beenden.
  await page.goto(`/transfers/${tid}`);
  await expect(page.locator("main")).toContainText("STARTED");
  await page.getByRole("button", { name: "Anhalten" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Anhalten" }).click();
  await expect(page.locator("main")).toContainText(/SUSPEND/, { timeout: 30_000 });
  await page.getByRole("button", { name: "Fortsetzen" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Fortsetzen" }).click();
  await expect(page.locator("main")).toContainText("STARTED", { timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Beenden" })).toBeVisible();
  await page.getByRole("button", { name: "Beenden" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Beenden" }).click();
  await expect(async () => {
    await page.getByRole("button", { name: "Aktualisieren" }).click();
    await expect(page.locator("main")).toContainText("TERMINATED", { timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
});

test("Verhandlungen zeigen den Abschluss und fuehren zum Vertrag", async ({ page }) => {
  await page.goto("/verhandlungen?richtung=CONSUMER");
  await geladen(page);
  const zeile = page.locator("main tbody tr").first();
  await expect(zeile).toContainText("FINALIZED");
  await zeile.getByRole("link", { name: "Vertrag →" }).click();
  await expect(page).toHaveURL(/\/vertraege\//);
  await expect(page.locator("main")).toContainText("Vertragsbedingungen");
});

test("falsche Partneradresse meldet einen lesbaren Fehler", async ({ page }) => {
  await page.goto("/katalog");
  await page.locator("input[name=did]").fill("did:web:example.org");
  await page.locator("input[name=adresse]").fill("ftp://falsch");
  await page.getByRole("button", { name: "Katalog abrufen" }).click();
  await expect(page.getByText(/muss mit http/)).toBeVisible();
});
