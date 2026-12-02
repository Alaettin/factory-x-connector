import { api } from "./api.js";

/**
 * Die Management API v3, ueber die Durchreiche des eigenen Servers.
 *
 * Anfragen gehen als **kompaktes JSON-LD mit `@vocab` edc** hinaus, so wie es unsere Skripte
 * und die HTTP-Beispiele tun. Antworten kommen ebenso kompakt zurueck; nur ODRL und einige
 * Katalogfelder tragen ein Praefix (`odrl:permission`, `edc:name`). `lies` gleicht das aus.
 */

export const EDC = "https://w3id.org/edc/v0.0.1/ns/";
export const ODRL = "http://www.w3.org/ns/odrl/2/";
export const KONTEXT = { "@vocab": EDC, odrl: ODRL };

export type JsonObjekt = Record<string, unknown>;

/** Basis der Durchreiche fuer einen Connector. */
export function mgmtPfad(connectorId: string, pfad: string): string {
  return `/api/c/${encodeURIComponent(connectorId)}/management/v3/${pfad.replace(/^\/+/, "")}`;
}

export function mgmt<T>(connectorId: string, pfad: string, optionen: RequestInit = {}): Promise<T> {
  return api<T>(mgmtPfad(connectorId, pfad), optionen);
}

export function post<T>(connectorId: string, pfad: string, koerper: unknown): Promise<T> {
  return mgmt<T>(connectorId, pfad, { method: "POST", body: JSON.stringify(koerper) });
}

export function put<T>(connectorId: string, pfad: string, koerper: unknown): Promise<T> {
  return mgmt<T>(connectorId, pfad, { method: "PUT", body: JSON.stringify(koerper) });
}

export function entferne(connectorId: string, pfad: string): Promise<void> {
  return mgmt<void>(connectorId, pfad, { method: "DELETE" });
}

export interface Kriterium {
  operandLeft: string;
  operator: string;
  operandRight: unknown;
}

/** QuerySpec mit grosser Grenze: die Listen blaettern im Browser, wie im alten Dashboard. */
export function abfrage(
  filter: Kriterium[] = [],
  sortierung?: { feld: string; richtung: "ASC" | "DESC" },
  limit = 1000,
): JsonObjekt {
  return {
    "@context": KONTEXT,
    "@type": "QuerySpec",
    offset: 0,
    limit,
    ...(sortierung !== undefined ? { sortField: sortierung.feld, sortOrder: sortierung.richtung } : {}),
    filterExpression: filter.map((f) => ({ "@type": "Criterion", ...f })),
  };
}

export function liste<T = JsonObjekt>(
  connectorId: string,
  typ:
    | "assets"
    | "policydefinitions"
    | "contractdefinitions"
    | "contractnegotiations"
    | "contractagreements"
    | "transferprocesses",
  filter: Kriterium[] = [],
  sortierung?: { feld: string; richtung: "ASC" | "DESC" },
): Promise<T[]> {
  return post<T[]>(connectorId, `${typ}/request`, abfrage(filter, sortierung));
}

const PRAEFIXE = ["", "edc:", "odrl:", "dct:", "dcat:", "dspace:", EDC, ODRL];

/** Liest ein Feld, egal mit welchem Praefix der Connector es kompaktiert hat. */
export function lies(objekt: unknown, ...namen: string[]): unknown {
  if (objekt === null || typeof objekt !== "object") return undefined;
  const o = objekt as JsonObjekt;
  for (const name of namen) {
    for (const p of PRAEFIXE) {
      const wert = o[`${p}${name}`];
      if (wert !== undefined) return wert;
    }
  }
  return undefined;
}

/** Ein Wert als Text: `@id`-Objekte, `@value`-Objekte und einfache Werte. */
export function text(wert: unknown): string | undefined {
  if (wert === undefined || wert === null) return undefined;
  if (typeof wert === "string") return wert;
  if (typeof wert === "number" || typeof wert === "boolean") return String(wert);
  if (Array.isArray(wert)) {
    const teile = wert.map(text).filter((t): t is string => t !== undefined);
    return teile.length > 0 ? teile.join(", ") : undefined;
  }
  if (typeof wert === "object") {
    const o = wert as JsonObjekt;
    if (typeof o["@value"] !== "undefined") return text(o["@value"]);
    if (typeof o["@id"] === "string") return kurz(o["@id"]);
  }
  return undefined;
}

export function liesText(objekt: unknown, ...namen: string[]): string | undefined {
  return text(lies(objekt, ...namen));
}

export function alsListe<T = JsonObjekt>(wert: unknown): T[] {
  if (wert === undefined || wert === null) return [];
  return (Array.isArray(wert) ? wert : [wert]) as T[];
}

/** `odrl:use` oder die volle IRI wird zu `use`, eine EDC-IRI zu ihrem Namen. */
export function kurz(iri: string): string {
  for (const p of [ODRL, EDC, "odrl:", "edc:"]) {
    if (iri.startsWith(p)) return iri.slice(p.length);
  }
  return iri;
}

export function id(objekt: unknown): string {
  return typeof objekt === "object" && objekt !== null
    ? String((objekt as JsonObjekt)["@id"] ?? "")
    : "";
}

/** Der lesbare Teil einer DID, etwa `participant-g-01`. */
export function partnerKurz(did: string | undefined): string {
  if (did === undefined || did === "") return "";
  return did.split(":").at(-1) ?? did;
}

/** Entfernt `@context`, damit Formulare und Anzeigen nicht darueber stolpern. */
export function ohneKontext<T extends JsonObjekt>(o: T): T {
  const { "@context": _k, ...rest } = o;
  return rest as T;
}
