import { expect, test } from "@playwright/test";
import { geladen, mgmt, testId, weg } from "./hilfen.js";

/**
 * Anlegen, Bearbeiten und Loeschen von Assets, Policies und Contract Definitions.
 * Alles, was ein Test anlegt, raeumt `afterEach` ueber die API weg, auch wenn er rot wird.
 */

const angelegt: string[] = [];

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    // Nur einen leeren Speicher fuellen: das Skript laeuft bei jeder Navigation erneut.
    if (localStorage.getItem("fx-einstellungen") === null) {
      localStorage.setItem("fx-einstellungen", JSON.stringify({ sprache: "de", erscheinung: "hell", pruefintervall: 30 }));
    }
  });
});

test.afterEach(async ({ request }) => {
  // Reihenfolge: erst Contract Definitions, dann Policies und Assets, auf die sie zeigen.
  for (const pfad of angelegt.sort((a, b) => Number(b.startsWith("contractdefinitions")) - Number(a.startsWith("contractdefinitions")))) {
    await weg(request, pfad);
  }
  angelegt.length = 0;
});

test("Asset HttpData mit Proxy und Eigenschaften: anlegen, bearbeiten, loeschen", async ({ page, request }) => {
  const id = testId("http");
  angelegt.push(`assets/${id}`);
  await page.goto("/assets/neu");
  await page.locator("input[name=id]").fill(id);
  await page.locator("input[name=name]").fill("E2E HTTP");
  await page.locator("input[name=contenttype]").fill("application/json");
  await expect(page.locator("select[name=type]")).toHaveValue("HttpData");
  await page.locator("input[name=baseUrl]").fill("https://example.org/daten");
  await page.getByRole("switch", { name: /Proxy/ }).check({ force: true });
  await page.locator("input[name=proxyPath]").fill("true");
  await page.getByRole("button", { name: "+ Eintrag" }).first().click();
  await page.getByLabel("Schlüssel", { exact: true }).first().fill("version");
  await page.getByLabel("Wert", { exact: true }).first().fill("3");
  await page.getByRole("button", { name: "Asset anlegen" }).click();

  await expect(page).toHaveURL(new RegExp(`/assets/${id}$`));
  await expect(page.getByRole("heading", { level: 1, name: "E2E HTTP" })).toBeVisible();
  await expect(page.locator("main")).toContainText("https://example.org/daten");
  await expect(page.locator("main")).toContainText("Keine Contract Definition bietet dieses Asset an");

  // Die API hat genau das gespeichert, die Zahl als Zahl.
  const gespeichert = (await (await mgmt(request, "GET", `assets/${id}`)).json()) as Record<string, Record<string, unknown>>;
  expect(gespeichert["properties"]?.["version"]).toBe(3);
  expect(gespeichert["dataAddress"]?.["proxyPath"]).toBe("true");
  expect(String(gespeichert["dataAddress"]?.["name"])).toMatch(/^edc-dashboard-/);

  await page.getByRole("link", { name: "Bearbeiten" }).click();
  await expect(page.locator("input[name=id]")).toHaveAttribute("readonly", "");
  await page.locator("input[name=name]").fill("E2E HTTP geändert");
  await page.getByRole("button", { name: "Asset speichern" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "E2E HTTP geändert" })).toBeVisible();

  await page.getByRole("button", { name: "Löschen" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Löschen" }).click();
  await expect(page).toHaveURL(/\/assets$/);
  await expect.poll(async () => (await mgmt(request, "GET", `assets/${id}`)).status()).toBe(404);
});

test("Asset AmazonS3 mit mehreren Objekten und Klartext-Zugang", async ({ page, request }) => {
  const id = testId("s3");
  angelegt.push(`assets/${id}`);
  await page.goto("/assets/neu");
  await page.locator("input[name=id]").fill(id);
  await page.locator("select[name=type]").selectOption("AmazonS3");
  await page.getByRole("button", { name: "Asset anlegen" }).click();
  await expect(page.getByText("Bitte die markierten Felder ausfüllen.")).toBeVisible();
  await page.locator("input[name=region]").fill("eu-central-1");
  await page.locator("input[name=bucketName]").fill("e2e-bucket");
  await page.getByRole("switch", { name: /Mehrere Objekte/ }).check({ force: true });
  await page.locator("input[name=objectPrefix]").fill("daten/");
  await page.getByRole("switch", { name: /Klartext/ }).check({ force: true });
  await page.locator("input[name=accessKeyId]").fill("AKIAE2E");
  await page.locator("input[name=secretAccessKey]").fill("geheim");
  await page.getByRole("button", { name: "Asset anlegen" }).click();
  await expect(page).toHaveURL(new RegExp(`/assets/${id}$`));
  // Geheimnisse erscheinen maskiert.
  await expect(page.locator("main")).not.toContainText("geheim");
  const a = (await (await mgmt(request, "GET", `assets/${id}`)).json()) as Record<string, Record<string, unknown>>;
  expect(a["dataAddress"]).toMatchObject({ type: "AmazonS3", region: "eu-central-1", bucketName: "e2e-bucket", objectPrefix: "daten/" });
});

test("Asset AzureStorage und ein Typ ohne eigenes Formular", async ({ page, request }) => {
  const azure = testId("azure");
  const frei = testId("frei");
  angelegt.push(`assets/${azure}`, `assets/${frei}`);

  await page.goto("/assets/neu");
  await page.locator("input[name=id]").fill(azure);
  await page.locator("select[name=type]").selectOption("AzureStorage");
  await page.locator("input[name=account]").fill("konto");
  await page.locator("input[name=container]").fill("behaelter");
  await page.locator("input[name=blobName]").fill("a/b.json");
  await page.getByRole("button", { name: "Asset anlegen" }).click();
  await expect(page).toHaveURL(new RegExp(`/assets/${azure}$`));

  await page.goto("/assets/neu");
  await page.locator("input[name=id]").fill(frei);
  await page.locator("select[name=type]").selectOption("HttpTlsData");
  await expect(page.getByText(/kein eigenes Formular/)).toBeVisible();
  await page.getByRole("button", { name: "+ Eintrag" }).first().click();
  await page.getByLabel("Schlüssel", { exact: true }).first().fill("baseUrl");
  await page.getByLabel("Wert", { exact: true }).first().fill("https://tls.example.org");
  await page.getByRole("button", { name: "Asset anlegen" }).click();
  await expect(page).toHaveURL(new RegExp(`/assets/${frei}$`));
  const a = (await (await mgmt(request, "GET", `assets/${frei}`)).json()) as Record<string, Record<string, unknown>>;
  expect(a["dataAddress"]).toMatchObject({ type: "HttpTlsData", baseUrl: "https://tls.example.org" });
});

test("Policy strukturiert mit Bedingung, danach im JSON-Modus bearbeitet", async ({ page, request }) => {
  const id = testId("policy");
  angelegt.push(`policydefinitions/${id}`);
  await page.goto("/policies/neu");
  await page.locator("input[name=id]").fill(id);
  await page.getByRole("button", { name: "+ Bedingung" }).click();
  await page.getByLabel("leftOperand").fill("fx-policy:Membership");
  await page.getByLabel("rightOperand").fill("active");
  await expect(page.locator("main")).toContainText("Erlaubt: use, wenn fx-policy:Membership = active");
  await page.getByRole("button", { name: "Policy anlegen" }).click();
  await expect(page).toHaveURL(new RegExp(`/policies/${id}$`));
  await expect(page.locator("main")).toContainText("wenn fx-policy:Membership = active");

  await page.getByRole("link", { name: "Bearbeiten" }).click();
  await page.getByRole("radio", { name: "JSON" }).click();
  await page.locator("textarea[name=prohibition]").fill('[{"action":"use"}]');
  await page.getByRole("button", { name: "Policy speichern" }).click();
  await expect(page.locator("main")).toContainText("Verboten: use");
  const p = (await (await mgmt(request, "GET", `policydefinitions/${id}`)).json()) as Record<string, unknown>;
  expect(JSON.stringify(p)).toContain("prohibition");

  // Ungueltiges JSON wird abgefangen, bevor es zum Connector geht.
  await page.getByRole("link", { name: "Bearbeiten" }).click();
  await page.getByRole("radio", { name: "JSON" }).click();
  await page.locator("textarea[name=obligation]").fill("[kaputt");
  await page.getByRole("button", { name: "Policy speichern" }).click();
  await expect(page.getByText(/Ungültiges JSON in obligation/)).toBeVisible();
});

test("Contract Definition mit zwei Assets bietet genau diese an", async ({ page, request }) => {
  const id = testId("cd");
  angelegt.push(`contractdefinitions/${id}`);
  await page.goto("/contract-definitions/neu");
  await geladen(page);
  await page.locator("input[name=id]").fill(id);
  await page.locator("select[name=accessPolicyId]").selectOption("fx-policy-offen");
  await page.locator("select[name=contractPolicyId]").selectOption("fx-policy-offen");
  await page.getByRole("checkbox").nth(0).check();
  await page.getByRole("checkbox").nth(1).check();
  await expect(page.getByText("2 von")).toBeVisible();
  await page.getByRole("button", { name: "Anlegen" }).click();
  await expect(page).toHaveURL(new RegExp(`/contract-definitions/${id}$`));

  const cd = (await (await mgmt(request, "GET", `contractdefinitions/${id}`)).json()) as Record<string, unknown>;
  expect(JSON.stringify(cd["assetsSelector"])).toContain('"operator":"in"');
  // Die Detailseite zeigt zwei angebotene Assets.
  await expect(page.getByRole("heading", { name: /Angebotene Assets/ }).locator("xpath=../..").getByRole("link")).toHaveCount(2);

  // "Alle Assets" warnt deutlich.
  await page.getByRole("link", { name: "Bearbeiten" }).click();
  await page.getByRole("radio", { name: "Alle Assets" }).click();
  await expect(page.getByText(/Ohne Auswahl werden alle/)).toBeVisible();
});
