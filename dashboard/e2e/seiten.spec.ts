import { expect, test } from "@playwright/test";
import { ENV, geladen } from "./hilfen.js";

const SEITEN: [string, RegExp][] = [
  ["/", /Übersicht/],
  ["/katalog", /Katalog/],
  ["/assets", /Assets/],
  ["/policies", /Policies/],
  ["/contract-definitions", /Contract Definitions/],
  ["/verhandlungen", /Verhandlungen/],
  ["/vertraege", /Verträge/],
  ["/transfers", /Transfers/],
  ["/einstellungen", /Einstellungen/],
];

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    // Nur einen leeren Speicher fuellen: das Skript laeuft bei jeder Navigation erneut.
    if (localStorage.getItem("fx-einstellungen") === null) {
      localStorage.setItem("fx-einstellungen", JSON.stringify({ sprache: "de", erscheinung: "hell", pruefintervall: 30 }));
    }
  });
});

test("jede Seite laedt ohne Fehler, ohne Schluessel und ohne waagerechten Ueberlauf", async ({ page }) => {
  const fehler: string[] = [];
  const schluessel: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") fehler.push(`${page.url()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => fehler.push(`${page.url()}: ${String(e)}`));
  page.on("request", (r) => {
    if (r.headers()["x-api-key"] !== undefined) schluessel.push(r.url());
  });
  page.on("response", async (r) => {
    const t = await r.text().catch(() => "");
    if (t.includes(ENV["MANAGEMENT_API_KEY"] ?? "§§§")) schluessel.push(r.url());
  });

  for (const [pfad, titel] of SEITEN) {
    await page.goto(pfad);
    await expect(page.getByRole("heading", { level: 1, name: titel })).toBeVisible();
    await geladen(page);
    const verschiebung = await page.evaluate(() => {
      window.scrollTo(10_000, window.scrollY);
      const x = window.scrollX;
      window.scrollTo(0, window.scrollY);
      return x;
    });
    expect(verschiebung, `${pfad} scrollt waagerecht`).toBe(0);
  }
  expect(fehler).toEqual([]);
  expect(schluessel).toEqual([]);
});

const LISTEN: [string, RegExp][] = [
  ["/assets", /pf-181363-nameplate/],
  ["/policies", /fx-policy-offen/],
  ["/contract-definitions", /pf-181363-vertrag/],
  ["/verhandlungen?richtung=CONSUMER", /fx-testasset-1/],
  ["/vertraege", /fx-testasset-1/],
  ["/transfers", /fx-testasset-1/],
];

for (const [pfad, inhalt] of LISTEN) {
  test(`Suche und Seitengroesse auf ${pfad}`, async ({ page }) => {
    await page.goto(pfad);
    await geladen(page);
    await expect(page.locator("main")).toContainText(inhalt);

    // Seitengroesse wirkt und steht in der Adresse.
    await page.getByLabel(/Pro Seite/).selectOption("5");
    await expect(page).toHaveURL(/groesse=5/);
    const zeilen = page.locator("main tbody tr");
    expect(await zeilen.count()).toBeLessThanOrEqual(5);

    // Alt+J springt ins Suchfeld; ein Unsinnswort leert die Liste, Leeren bringt sie zurueck.
    await page.locator("body").press("Alt+j");
    await expect(page.getByRole("searchbox")).toBeFocused();
    await page.keyboard.type("zzz-kein-treffer");
    await expect(page.getByText(/Keine Treffer/)).toBeVisible();
    await expect(page).toHaveURL(/suche=zzz-kein-treffer/);
    await page.getByRole("searchbox").fill("");
    await expect(page.locator("main")).toContainText(inhalt);
  });
}

test("Blaettern auf Seite 2 zeigt andere Eintraege", async ({ page }) => {
  await page.goto("/assets?groesse=5");
  await geladen(page);
  const ersteSeite = await page.locator("main tbody tr").first().innerText();
  await page.getByRole("button", { name: "Nächste Seite" }).click();
  await expect(page).toHaveURL(/seite=2/);
  await expect(page.locator("main tbody tr").first()).not.toHaveText(ersteSeite);
  await expect(page.getByText(/Zeige 6 bis/)).toBeVisible();
});

test("Sprache und dunkle Erscheinung schalten um und bleiben", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("radio", { name: "en" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
  await page.goto("/einstellungen");
  await page.getByRole("radio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
});

test("JSON-Ansicht: Baum, Text und expandiert", async ({ page }) => {
  await page.goto("/policies/fx-policy-offen");
  await page.getByRole("button", { name: "JSON" }).click();
  const fenster = page.getByRole("dialog");
  await expect(fenster).toContainText("fx-policy-offen");
  await fenster.getByRole("radio", { name: "Expandiert" }).click();
  await expect(fenster).toContainText("http://www.w3.org/ns/odrl/2/permission");
  await fenster.getByRole("radio", { name: "Text" }).click();
  await expect(fenster.locator("pre")).toContainText('"@id": "fx-policy-offen"');
});

test("ohne Sitzung gibt es nur die Anmeldung", async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await ctx.newPage();
  await page.goto("/vertraege");
  await expect(page.getByRole("heading", { name: /Anmelden|Sign in/ })).toBeVisible();
  const r = await page.request.get("/api/c/standard/management/v3/assets");
  expect(r.status()).toBe(401);
  await ctx.close();
});
