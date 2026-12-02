import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type APIRequestContext, type Page } from "@playwright/test";

/** Werte aus der .env im Repo-Wurzelverzeichnis. Nie ausgeben. */
export const ENV: Record<string, string> = Object.fromEntries(
  readFileSync(resolve(process.cwd(), "../.env"), "utf8")
    .split(/\r?\n/)
    .filter((z) => /^[A-Z_]+=/.test(z))
    .map((z) => [z.slice(0, z.indexOf("=")), z.slice(z.indexOf("=") + 1)]),
);

export const KONTEXT = { "@vocab": "https://w3id.org/edc/v0.0.1/ns/" };

/** Management API ueber die Durchreiche, mit der Sitzung des Tests. */
export async function mgmt(request: APIRequestContext, methode: "GET" | "POST" | "DELETE", pfad: string, koerper?: unknown) {
  const url = `/api/c/standard/management/v3/${pfad}`;
  const r =
    methode === "GET"
      ? await request.get(url)
      : methode === "DELETE"
        ? await request.delete(url)
        : await request.post(url, { data: koerper });
  return r;
}

export async function existiert(request: APIRequestContext, pfad: string): Promise<boolean> {
  return (await mgmt(request, "GET", pfad)).status() === 200;
}

/** Loescht, falls vorhanden; ein 404 ist dabei kein Fehler. */
export async function weg(request: APIRequestContext, pfad: string): Promise<void> {
  const r = await mgmt(request, "DELETE", pfad);
  expect([200, 204, 404]).toContain(r.status());
}

/** Wartet, bis keine Ladeanzeige mehr steht. */
export async function geladen(page: Page): Promise<void> {
  await expect(page.getByText(/Wird geladen|Loading …/)).toHaveCount(0, { timeout: 30_000 });
}

/** Ein Name, der sich keinem echten Datensatz in die Quere kommt. */
export function testId(art: string): string {
  return `e2e-${art}-${Date.now().toString(36)}`;
}
