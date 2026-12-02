import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import type { ServerEnv } from "./env.js";
import { badRequest, conflict, notFound } from "./errors.js";

/**
 * Connectoren, mit denen das Dashboard spricht.
 *
 * Der **Standard-Connector** kommt aus der Umgebung und laesst sich weder aendern noch
 * loeschen. Weitere legt der Nutzer in den Einstellungen an; sie liegen als JSON-Datei im
 * Datenordner, weil es nur eine Handvoll Eintraege sind.
 *
 * **Schluessel verlassen den Server nie.** Nach aussen gehen sie nur als `hatApiToken` und
 * `hatAuthHeader`.
 */

export const STANDARD_ID = "standard";

export interface Connector {
  id: string;
  name: string;
  managementUrl: string;
  managementApiVersion: string;
  defaultUrl: string;
  protocolUrl: string;
  protocolVersion: string;
  did?: string;
  apiToken?: string;
  authHeaderName?: string;
  authHeaderValue?: string;
  federatedCatalogUrl?: string;
  identityUrl?: string;
  identityApiVersion?: string;
  presentationUrl?: string;
}

export interface ConnectorOeffentlich extends Omit<Connector, "apiToken" | "authHeaderValue"> {
  standard: boolean;
  hatApiToken: boolean;
  hatAuthHeader: boolean;
}

const URL_MUSTER = /^https?:\/\/.+$/;
const DID_MUSTER = /^did:web:.+$/;

function oeffentlich(c: Connector, standard: boolean): ConnectorOeffentlich {
  const { apiToken, authHeaderValue, ...rest } = c;
  return {
    ...rest,
    standard,
    hatApiToken: apiToken !== undefined && apiToken !== "",
    hatAuthHeader: authHeaderValue !== undefined && authHeaderValue !== "",
  };
}

/** Kopfzeilen fuer Aufrufe an die Management API dieses Connectors. */
export function authKopfzeilen(c: Connector): Record<string, string> {
  const k: Record<string, string> = {};
  if (c.apiToken !== undefined && c.apiToken !== "") k["x-api-key"] = c.apiToken;
  if (
    c.authHeaderName !== undefined &&
    c.authHeaderName !== "" &&
    c.authHeaderValue !== undefined
  ) {
    k[c.authHeaderName.toLowerCase()] = c.authHeaderValue;
  }
  return k;
}

export class ConnectorAblage {
  private readonly datei: string;
  private readonly standard: Connector;

  constructor(env: ServerEnv) {
    this.datei = join(env.dataDir, "connectoren.json");
    const s = env.standard;
    this.standard = {
      id: STANDARD_ID,
      name: s.name,
      managementUrl: s.managementUrl,
      managementApiVersion: "v3",
      defaultUrl: s.defaultUrl,
      protocolUrl: s.protocolUrl,
      protocolVersion: s.protocolVersion,
      did: s.did,
      apiToken: s.apiKey,
    };
  }

  private weitere(): Connector[] {
    try {
      const roh = JSON.parse(readFileSync(this.datei, "utf8")) as unknown;
      return Array.isArray(roh) ? (roh as Connector[]) : [];
    } catch {
      return [];
    }
  }

  /**
   * Schreibt atomar: erst eine Nachbardatei, dann umbenennen. Ein Abbruch mittendrin
   * hinterlaesst so nie eine halbe Datei, die beim naechsten Lesen alle Eintraege verliert.
   */
  private speichere(liste: Connector[]): void {
    mkdirSync(join(this.datei, ".."), { recursive: true });
    const tmp = `${this.datei}.tmp`;
    writeFileSync(tmp, JSON.stringify(liste, null, 2), { encoding: "utf8", mode: 0o600 });
    renameSync(tmp, this.datei);
  }

  alle(): Connector[] {
    return [this.standard, ...this.weitere()];
  }

  finde(id: string): Connector | null {
    return this.alle().find((c) => c.id === id) ?? null;
  }

  liste(): ConnectorOeffentlich[] {
    return this.alle().map((c) => oeffentlich(c, c.id === STANDARD_ID));
  }

  anlegen(eingabe: Connector): ConnectorOeffentlich {
    const liste = this.weitere();
    this.pruefeName(eingabe.name, null);
    const neu = { ...eingabe, id: randomUUID() };
    this.speichere([...liste, neu]);
    return oeffentlich(neu, false);
  }

  aendern(
    id: string,
    eingabe: Connector,
    entferne: { token: boolean; header: boolean },
  ): ConnectorOeffentlich {
    if (id === STANDARD_ID) throw badRequest("standard-fest", "The default connector is fixed.");
    const liste = this.weitere();
    const stelle = liste.findIndex((c) => c.id === id);
    const alt = liste[stelle];
    if (alt === undefined) throw notFound("connector-unbekannt", "Unknown connector.");
    this.pruefeName(eingabe.name, id);
    /*
     * Ein leeres Geheimnis im Formular heisst "unveraendert lassen": der Browser kennt den
     * alten Wert nicht und kann ihn deshalb gar nicht mitschicken. Entfernt wird es nur
     * ausdruecklich ueber `entferne*`.
     */
    const neu: Connector = { ...eingabe, id };
    const token = entferne.token ? undefined : (eingabe.apiToken ?? alt.apiToken);
    const header = entferne.header ? undefined : (eingabe.authHeaderValue ?? alt.authHeaderValue);
    if (token === undefined) delete neu.apiToken;
    else neu.apiToken = token;
    if (header === undefined) delete neu.authHeaderValue;
    else neu.authHeaderValue = header;
    liste[stelle] = neu;
    this.speichere(liste);
    return oeffentlich(neu, false);
  }

  entfernen(id: string): void {
    if (id === STANDARD_ID) throw badRequest("standard-fest", "The default connector is fixed.");
    const liste = this.weitere();
    if (!liste.some((c) => c.id === id)) {
      throw notFound("connector-unbekannt", "Unknown connector.");
    }
    this.speichere(liste.filter((c) => c.id !== id));
  }

  private pruefeName(name: string, eigeneId: string | null): void {
    const doppelt = this.alle().some(
      (c) => c.id !== eigeneId && c.name.trim().toLowerCase() === name.trim().toLowerCase(),
    );
    if (doppelt) throw conflict("name-doppelt", "A connector with this name already exists.");
  }
}

function optional(wert: unknown): string | undefined {
  return typeof wert === "string" && wert.trim() !== "" ? wert.trim() : undefined;
}

/** Prueft und normalisiert ein Formular. Die Felder entsprechen dem alten Dashboard. */
export function leseEingabe(roh: unknown): Connector {
  const o = (roh ?? {}) as Record<string, unknown>;
  const name = optional(o["name"]);
  if (name === undefined) throw badRequest("feld-fehlt", "Name is required.", { feld: "name" });

  const url = (feld: string, pflicht: boolean): string | undefined => {
    const w = optional(o[feld]);
    if (w === undefined) {
      if (pflicht) throw badRequest("feld-fehlt", `${feld} is required.`, { feld });
      return undefined;
    }
    if (!URL_MUSTER.test(w)) throw badRequest("url-ungueltig", `${feld} must be http(s).`, { feld });
    return w.replace(/\/+$/, "");
  };

  const did = optional(o["did"]);
  if (did !== undefined && !DID_MUSTER.test(did)) {
    throw badRequest("did-ungueltig", "DID must start with did:web:.", { feld: "did" });
  }

  const ergebnis: Connector = {
    id: "",
    name,
    managementUrl: url("managementUrl", true) as string,
    managementApiVersion: optional(o["managementApiVersion"]) ?? "v3",
    defaultUrl: url("defaultUrl", true) as string,
    protocolUrl: url("protocolUrl", true) as string,
    protocolVersion: optional(o["protocolVersion"]) ?? "dataspace-protocol-http:2025-1",
  };
  const rest: Partial<Connector> = {
    did,
    apiToken: optional(o["apiToken"]),
    authHeaderName: optional(o["authHeaderName"]),
    authHeaderValue: optional(o["authHeaderValue"]),
    federatedCatalogUrl: url("federatedCatalogUrl", false),
    identityUrl: url("identityUrl", false),
    identityApiVersion: optional(o["identityApiVersion"]),
    presentationUrl: url("presentationUrl", false),
  };
  for (const [k, v] of Object.entries(rest)) {
    if (v !== undefined) (ergebnis as unknown as Record<string, unknown>)[k] = v;
  }
  return ergebnis;
}

export interface Gesundheit {
  gesund: boolean;
  status: number | null;
  dauerMs: number;
  geprueft: string;
  meldung?: string;
}

/** `GET {defaultUrl}/check/health`, wie das alte Dashboard. */
export async function pruefeGesundheit(c: Pick<Connector, "defaultUrl">): Promise<Gesundheit> {
  const start = Date.now();
  try {
    const antwort = await fetch(`${c.defaultUrl}/check/health`, {
      signal: AbortSignal.timeout(10_000),
    });
    const text = await antwort.text();
    let gesund = antwort.ok;
    try {
      const j = JSON.parse(text) as { isSystemHealthy?: boolean };
      if (typeof j.isSystemHealthy === "boolean") gesund = gesund && j.isSystemHealthy;
    } catch {
      // Kein JSON: dann entscheidet der Status.
    }
    return {
      gesund,
      status: antwort.status,
      dauerMs: Date.now() - start,
      geprueft: new Date().toISOString(),
    };
  } catch (e) {
    return {
      gesund: false,
      status: null,
      dauerMs: Date.now() - start,
      geprueft: new Date().toISOString(),
      meldung: e instanceof Error ? e.message : String(e),
    };
  }
}

export function connectorRouten(app: FastifyInstance, ablage: ConnectorAblage): void {
  const geschuetzt = {
    onRequest: (req: Parameters<typeof app.verlangeAnmeldung>[0]) => app.verlangeAnmeldung(req),
  };

  app.get("/api/connectoren", geschuetzt, async () => ablage.liste());

  /**
   * Prueft einen Connector **vor dem Speichern**, wie das alte Formular. Ein Eintrag, der
   * nicht antwortet, wird nicht angelegt, sonst steht er danach rot in der Liste und der
   * Nutzer weiss nicht, ob er sich vertippt hat.
   */
  app.post("/api/connectoren", geschuetzt, async (req, reply) => {
    const eingabe = leseEingabe(req.body);
    const g = await pruefeGesundheit(eingabe);
    if (!g.gesund) {
      throw badRequest("connector-ungesund", "The connector did not report healthy.", {
        gesundheit: g,
      });
    }
    return reply.code(201).send(ablage.anlegen(eingabe));
  });

  app.put("/api/connectoren/:id", geschuetzt, async (req) => {
    const { id } = req.params as { id: string };
    const roh = (req.body ?? {}) as Record<string, unknown>;
    const eingabe = leseEingabe(roh);
    const g = await pruefeGesundheit(eingabe);
    if (!g.gesund) {
      throw badRequest("connector-ungesund", "The connector did not report healthy.", {
        gesundheit: g,
      });
    }
    return ablage.aendern(id, eingabe, {
      token: roh["entferneApiToken"] === true,
      header: roh["entferneAuthHeader"] === true,
    });
  });

  app.delete("/api/connectoren/:id", geschuetzt, async (req, reply) => {
    const { id } = req.params as { id: string };
    ablage.entfernen(id);
    return reply.code(204).send();
  });

  app.get("/api/c/:id/health", geschuetzt, async (req) => {
    const { id } = req.params as { id: string };
    const c = ablage.finde(id);
    if (c === null) throw notFound("connector-unbekannt", "Unknown connector.");
    return pruefeGesundheit(c);
  });
}
