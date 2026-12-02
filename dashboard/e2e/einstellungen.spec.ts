import { expect, test } from "@playwright/test";
import { ENV } from "./hilfen.js";

/** Weitere Connectoren: Pruefung vor dem Speichern, Wechsel, Katalog ueber den Eintrag, Loeschen. */

const NAME = "E2E zweiter Zugang";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("fx-einstellungen", JSON.stringify({ sprache: "de", erscheinung: "hell", pruefintervall: 30 }));
    localStorage.removeItem("fx-connector");
  });
});

test.afterEach(async ({ request }) => {
  const liste = (await (await request.get("/api/connectoren")).json()) as { id: string; name: string }[];
  for (const c of liste.filter((x) => x.name === NAME)) await request.delete(`/api/connectoren/${c.id}`);
});

test("Connector hinzufuegen, verwenden, Katalog abfragen, entfernen", async ({ page }) => {
  await page.goto("/einstellungen");
  await page.getByRole("button", { name: "+ Connector hinzufügen" }).click();
  const f = page.getByRole("dialog");
  await f.locator("input[name=name]").fill(NAME);
  await f.locator("input[name=managementUrl]").fill("http://fx-controlplane:8081/management");
  await f.locator("input[name=defaultUrl]").fill("http://fx-controlplane:8080/nicht-da");
  await f.locator("input[name=protocolUrl]").fill("http://fx-gateway:8080/api/v1/dsp/2025-1");
  await f.locator("input[name=did]").fill(ENV["PARTICIPANT_ID"] ?? "");
  await f.locator("input[name=apiToken]").fill(ENV["MANAGEMENT_API_KEY"] ?? "");

  // Erst ein Fehler: die Default-URL antwortet nicht gesund.
  await f.getByRole("button", { name: "Prüfen und speichern" }).click();
  await expect(f.getByText(/meldet sich nicht gesund/)).toBeVisible({ timeout: 30_000 });

  await f.locator("input[name=defaultUrl]").fill("http://fx-controlplane:8080/api");
  await f.getByRole("button", { name: "Prüfen und speichern" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const zeile = page.locator("main tbody tr", { hasText: NAME });
  await expect(zeile).toContainText("API-Key");

  // Der Schluessel kommt nie zurueck.
  const liste = await (await page.request.get("/api/connectoren")).text();
  expect(liste).not.toContain(ENV["MANAGEMENT_API_KEY"] ?? "§§§");

  await zeile.getByRole("button", { name: "Verwenden" }).click();
  await expect(page.getByRole("button", { name: new RegExp(`Connector: ${NAME}`) })).toBeVisible();
  await page.goto("/assets");
  await expect(page.locator("main")).toContainText("pf-181363-nameplate");

  // Katalog ueber den eingetragenen Connector: zurueck auf den Standard und von dort fragen.
  await page.goto("/einstellungen");
  await page.locator("main tbody tr", { hasText: "participant-g-01" }).getByRole("button", { name: "Verwenden" }).click();
  await page.goto("/katalog");
  await page.getByRole("radio", { name: "Eingetragener Connector" }).click();
  await page.getByRole("combobox").selectOption({ label: `${NAME} (participant-g-01)` });
  await page.getByRole("button", { name: "Katalog abrufen" }).click();
  await expect(page.getByText(/von \d+ Angeboten/)).toBeVisible({ timeout: 60_000 });

  await page.goto("/einstellungen");
  await page.locator("main tbody tr", { hasText: NAME }).getByRole("button", { name: "Löschen" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Entfernen" }).click();
  await expect(page.locator("main tbody tr", { hasText: NAME })).toHaveCount(0);
});

test("Der Standard-Connector laesst sich nicht entfernen", async ({ page }) => {
  await page.goto("/einstellungen");
  const zeile = page.locator("main tbody tr", { hasText: "Standard" });
  await expect(zeile.getByRole("button", { name: "Löschen" })).toHaveCount(0);
});
