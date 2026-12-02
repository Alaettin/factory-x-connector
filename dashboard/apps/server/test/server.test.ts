import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildServer } from "../src/app.js";
import { readEnv } from "../src/env.js";

(globalThis as Record<string, unknown>)["__APP_VERSION__"] = "test";

const SCHLUESSEL = "geheimer-management-schluessel-0123456789";

/**
 * Ein nachgebauter Connector: Management API, Health und eine Data Plane. Er merkt sich die
 * Kopfzeilen der letzten Anfrage, damit die Tests sehen, was der Server weiterreicht.
 */
let attrappe: FastifyInstance;
let basis = "";
let letzteKopfzeilen: Record<string, unknown> = {};
let edrEndpunkt = "";
let gesund = true;

let app: FastifyInstance;
let datenOrdner = "";

async function anmelden(): Promise<string> {
  const a = await app.inject({
    method: "POST",
    url: "/api/auth/anmelden",
    payload: { email: "Admin@Example.org", passwort: "richtiges-passwort" },
  });
  expect(a.statusCode).toBe(200);
  const keks = a.cookies.find((k) => k.name === "fx_sitzung");
  expect(keks).toBeDefined();
  return `fx_sitzung=${keks?.value ?? ""}`;
}

beforeAll(async () => {
  attrappe = Fastify();
  attrappe.post("/management/v3/assets/request", async (req) => {
    letzteKopfzeilen = req.headers;
    return [{ "@id": "a1", body: req.body }];
  });
  attrappe.get("/management/v3/edrs/:id/dataaddress", async (req) => {
    letzteKopfzeilen = req.headers;
    return { endpoint: edrEndpunkt, authorization: "edr-token" };
  });
  attrappe.get("/api/check/health", async () => (gesund ? { isSystemHealthy: true } : { isSystemHealthy: false }));
  attrappe.get("/api/public", async (req, reply) => {
    if (req.headers.authorization !== "edr-token") return reply.code(401).send("nein");
    return { idShort: "Nameplate" };
  });
  attrappe.get("/management/geheim", async () => ({ geheim: true }));
  await attrappe.listen({ port: 0, host: "127.0.0.1" });
  const adr = attrappe.server.address();
  basis = `http://127.0.0.1:${typeof adr === "object" && adr !== null ? String(adr.port) : ""}`;
});

afterAll(async () => {
  await attrappe.close();
});

beforeEach(async () => {
  if (app !== undefined) await app.close();
  if (datenOrdner !== "") rmSync(datenOrdner, { recursive: true, force: true });
  datenOrdner = mkdtempSync(join(tmpdir(), "fx-dashboard-"));
  gesund = true;
  edrEndpunkt = `${basis}/api/public`;
  app = await buildServer(
    readEnv({
      SESSION_SECRET: "x".repeat(40),
      DASHBOARD_USER: "admin@example.org",
      DASHBOARD_PASSWORD: "richtiges-passwort",
      CP_HOST: "unbenutzt",
      CP_MANAGEMENT_URL: `${basis}/management`,
      CP_DEFAULT_URL: `${basis}/api`,
      PARTICIPANT_ID: "did:web:example.org:user:participant-x",
      PUBLIC_BASE_URL: "https://connector.example.org",
      MANAGEMENT_API_KEY: SCHLUESSEL,
      DATA_DIR: datenOrdner,
      LOG_LEVEL: "silent",
    }),
  );
});

describe("Anmeldung", () => {
  it("verweigert alles ohne Sitzung", async () => {
    for (const url of ["/api/connectoren", "/api/auth/ich", "/api/c/standard/health"]) {
      expect((await app.inject({ url })).statusCode).toBe(401);
    }
    const r = await app.inject({ method: "POST", url: "/api/c/standard/management/v3/assets/request", payload: {} });
    expect(r.statusCode).toBe(401);
    expect(r.body).not.toContain(SCHLUESSEL);
  });

  it("lehnt falsches Passwort und falschen Nutzer ab", async () => {
    for (const payload of [
      { email: "admin@example.org", passwort: "falsch" },
      { email: "jemand@example.org", passwort: "richtiges-passwort" },
    ]) {
      const r = await app.inject({ method: "POST", url: "/api/auth/anmelden", payload });
      expect(r.statusCode).toBe(401);
      expect(r.json()).toMatchObject({ code: "anmeldung-falsch" });
    }
  });

  it("meldet an und ab", async () => {
    const keks = await anmelden();
    const ich = await app.inject({ url: "/api/auth/ich", headers: { cookie: keks } });
    expect(ich.json()).toMatchObject({ name: "admin@example.org" });
    const ab = await app.inject({ method: "POST", url: "/api/auth/abmelden", headers: { cookie: keks } });
    expect(ab.statusCode).toBe(204);
    expect(ab.cookies.find((k) => k.name === "fx_sitzung")?.value).toBe("");
  });

  it("verwirft ein gefaelschtes Cookie", async () => {
    const r = await app.inject({
      url: "/api/auth/ich",
      headers: { cookie: "fx_sitzung=eyJzdWIiOiJhZG1pbkBleGFtcGxlLm9yZyIsImV4cCI6OTk5OTk5OTk5OTk5OX0.falsch" },
    });
    expect(r.statusCode).toBe(401);
  });

  it("begrenzt Anmeldeversuche", async () => {
    let letzter = 0;
    for (let i = 0; i < 11; i++) {
      letzter = (
        await app.inject({
          method: "POST",
          url: "/api/auth/anmelden",
          payload: { email: "admin@example.org", passwort: "falsch" },
        })
      ).statusCode;
    }
    expect(letzter).toBe(429);
  });
});

describe("Durchreiche", () => {
  it("setzt den Schluessel serverseitig und reicht die Antwort durch", async () => {
    const keks = await anmelden();
    const r = await app.inject({
      method: "POST",
      url: "/api/c/standard/management/v3/assets/request",
      headers: { cookie: keks, "x-api-key": "vom-browser" },
      payload: { limit: 5 },
    });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual([{ "@id": "a1", body: { limit: 5 } }]);
    expect(letzteKopfzeilen["x-api-key"]).toBe(SCHLUESSEL);
    expect(letzteKopfzeilen["cookie"]).toBeUndefined();
    expect(r.body).not.toContain(SCHLUESSEL);
  });

  it("laesst keinen Ausbruch aus dem Management-Pfad zu", async () => {
    const keks = await anmelden();
    for (const url of [
      "/api/c/standard/management/%2E%2E/api/check/health",
      "/api/c/standard/management/v3/%2e%2e/%2e%2e/api/public",
      "/api/c/standard/management/..%2Fapi%2Fpublic",
    ]) {
      letzteKopfzeilen = {};
      const r = await app.inject({ url, headers: { cookie: keks } });
      // 400 aus der eigenen Pruefung oder 404, wenn schon das Routing den Pfad aufloest.
      expect([400, 404], url).toContain(r.statusCode);
      expect(letzteKopfzeilen["x-api-key"], url).toBeUndefined();
    }
  });

  it("liefert die Connectorliste ohne Schluessel", async () => {
    const keks = await anmelden();
    const r = await app.inject({ url: "/api/connectoren", headers: { cookie: keks } });
    expect(r.statusCode).toBe(200);
    expect(r.body).not.toContain(SCHLUESSEL);
    expect(r.json()[0]).toMatchObject({ id: "standard", standard: true, hatApiToken: true, name: "participant-x" });
  });

  it("prueft die Gesundheit", async () => {
    const keks = await anmelden();
    const r = await app.inject({ url: "/api/c/standard/health", headers: { cookie: keks } });
    expect(r.json()).toMatchObject({ gesund: true, status: 200 });
    gesund = false;
    const r2 = await app.inject({ url: "/api/c/standard/health", headers: { cookie: keks } });
    expect(r2.json()).toMatchObject({ gesund: false });
  });
});

describe("Daten ansehen", () => {
  it("holt die Daten ueber die EDR", async () => {
    const keks = await anmelden();
    const r = await app.inject({ url: "/api/c/standard/daten/tp-1", headers: { cookie: keks } });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ idShort: "Nameplate" });
    expect(letzteKopfzeilen["x-api-key"]).toBe(SCHLUESSEL);
  });

  it.each([
    ["fremder Pfad", () => `${basis}/management/geheim`],
    ["Userinfo", () => `http://evil@${basis.slice(7)}/api/public`],
    ["anderes Schema", () => `file:///etc/passwd`],
    ["Pfad mit Abfrage", () => `${basis}/api/public?x=1`],
  ])("lehnt %s ab", async (_name, ziel) => {
    const keks = await anmelden();
    edrEndpunkt = ziel();
    const r = await app.inject({ url: "/api/c/standard/daten/tp-1", headers: { cookie: keks } });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toMatchObject({ code: "endpunkt-verboten" });
  });
});

describe("Weitere Connectoren", () => {
  const formular = () => ({
    name: "Partner A",
    managementUrl: `${basis}/management`,
    defaultUrl: `${basis}/api`,
    protocolUrl: "https://partner.example.org/api/v1/dsp/2025-1",
    did: "did:web:partner.example.org",
    apiToken: "partner-geheimnis",
  });

  it("legt an, maskiert, aendert und loescht", async () => {
    const keks = await anmelden();
    const neu = await app.inject({ method: "POST", url: "/api/connectoren", headers: { cookie: keks }, payload: formular() });
    expect(neu.statusCode).toBe(201);
    expect(neu.body).not.toContain("partner-geheimnis");
    const id = (neu.json() as { id: string }).id;

    // Auf dem Volume liegt der Schluessel, in keiner Antwort.
    expect(readFileSync(join(datenOrdner, "connectoren.json"), "utf8")).toContain("partner-geheimnis");

    const doppelt = await app.inject({ method: "POST", url: "/api/connectoren", headers: { cookie: keks }, payload: formular() });
    expect(doppelt.statusCode).toBe(409);

    // Leeres Geheimnis beim Aendern heisst: behalten.
    const geaendert = await app.inject({
      method: "PUT",
      url: `/api/connectoren/${id}`,
      headers: { cookie: keks },
      payload: { ...formular(), name: "Partner B", apiToken: "" },
    });
    expect(geaendert.json()).toMatchObject({ name: "Partner B", hatApiToken: true });

    // Die Durchreiche nimmt den Schluessel des gewaehlten Connectors.
    await app.inject({
      method: "POST",
      url: `/api/c/${id}/management/v3/assets/request`,
      headers: { cookie: keks },
      payload: {},
    });
    expect(letzteKopfzeilen["x-api-key"]).toBe("partner-geheimnis");

    const entfernt = await app.inject({
      method: "PUT",
      url: `/api/connectoren/${id}`,
      headers: { cookie: keks },
      payload: { ...formular(), name: "Partner B", entferneApiToken: true },
    });
    expect(entfernt.json()).toMatchObject({ hatApiToken: false });

    const weg = await app.inject({ method: "DELETE", url: `/api/connectoren/${id}`, headers: { cookie: keks } });
    expect(weg.statusCode).toBe(204);
    const liste = await app.inject({ url: "/api/connectoren", headers: { cookie: keks } });
    expect((liste.json() as unknown[]).length).toBe(1);
  });

  it("lehnt einen ungesunden Connector und ungueltige Felder ab", async () => {
    const keks = await anmelden();
    gesund = false;
    const r = await app.inject({ method: "POST", url: "/api/connectoren", headers: { cookie: keks }, payload: formular() });
    expect(r.json()).toMatchObject({ code: "connector-ungesund" });
    gesund = true;
    const url = await app.inject({
      method: "POST",
      url: "/api/connectoren",
      headers: { cookie: keks },
      payload: { ...formular(), managementUrl: "ftp://x" },
    });
    expect(url.json()).toMatchObject({ code: "url-ungueltig", feld: "managementUrl" });
    const did = await app.inject({
      method: "POST",
      url: "/api/connectoren",
      headers: { cookie: keks },
      payload: { ...formular(), did: "did:key:abc" },
    });
    expect(did.json()).toMatchObject({ code: "did-ungueltig" });
  });

  it("schuetzt den Standard-Connector", async () => {
    const keks = await anmelden();
    const r = await app.inject({ method: "DELETE", url: "/api/connectoren/standard", headers: { cookie: keks } });
    expect(r.statusCode).toBe(400);
  });
});
