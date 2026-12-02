import { expect, test } from "@playwright/test";
import { ENV } from "./hilfen.js";

test.use({ storageState: { cookies: [], origins: [] } });

test("falsches Passwort zeigt eine Meldung, richtiges meldet an", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel(/E-Mail|Email/).fill(ENV["DASHBOARD_USER"] ?? "");
  await page.getByLabel(/Passwort|Password/).fill("falsch");
  await page.getByRole("button", { name: /Anmelden|Sign in/ }).click();
  await expect(page.getByRole("alert")).toContainText(/nicht korrekt|not correct/);

  await page.getByLabel(/Passwort|Password/).fill(ENV["DASHBOARD_PASSWORD"] ?? "");
  await page.getByRole("button", { name: /Anmelden|Sign in/ }).click();
  await expect(page.getByRole("heading", { name: /Übersicht|Overview/ })).toBeVisible();
  await page.context().storageState({ path: "e2e/.sitzung.json" });
});
