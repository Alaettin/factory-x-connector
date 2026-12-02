import { ApiFehler } from "./api.js";
import { KONTEXT, alsListe, id, lies, liesText, liste, mgmt, post, type JsonObjekt } from "./edc.js";

export const PULL = "HttpData-PULL";

/** Transfers zu einem Vertrag, neueste zuerst. `typ` trennt beim Selbsttest die beiden Seiten. */
export function transfersZumVertrag(connectorId: string, vertragId: string, typ?: "CONSUMER" | "PROVIDER"): Promise<JsonObjekt[]> {
  return liste(
    connectorId,
    "transferprocesses",
    [
      { operandLeft: "contractId", operator: "=", operandRight: vertragId },
      ...(typ !== undefined ? [{ operandLeft: "type", operator: "=", operandRight: typ }] : []),
    ],
    { feld: "stateTimestamp", richtung: "DESC" },
  );
}

/** Die Transferarten, die der Anbieter fuer ein Asset anbietet (`dct:format` der Distributionen). */
export async function transferarten(connectorId: string, assetId: string, adresse: string, anbieter: string, protokoll: string): Promise<{ arten: string[]; datensatz: JsonObjekt }> {
  const datensatz = await post<JsonObjekt>(connectorId, "catalog/dataset/request", {
    "@context": KONTEXT,
    "@type": "DatasetRequest",
    "@id": assetId,
    counterPartyAddress: adresse,
    counterPartyId: anbieter,
    protocol: protokoll,
  });
  const arten = Array.from(new Set(alsListe(lies(datensatz, "distribution")).map((d) => liesText(d, "format") ?? "").filter((f) => f !== "")));
  return { arten, datensatz };
}

export interface TransferStart {
  connectorId: string;
  vertragId: string;
  assetId: string;
  adresse: string;
  anbieter: string;
  protokoll: string;
  art: string;
  ziel?: JsonObjekt;
}

export async function starteTransfer(s: TransferStart): Promise<string> {
  const antwort = await post<JsonObjekt>(s.connectorId, "transferprocesses", {
    "@context": KONTEXT,
    "@type": "TransferRequest",
    counterPartyAddress: s.adresse,
    counterPartyId: s.anbieter,
    protocol: s.protokoll,
    contractId: s.vertragId,
    assetId: s.assetId,
    transferType: s.art,
    ...(s.ziel !== undefined ? { dataDestination: { "@type": "DataAddress", ...s.ziel } } : {}),
  });
  return id(antwort);
}

export function holeTransfer(connectorId: string, tid: string): Promise<JsonObjekt> {
  return mgmt<JsonObjekt>(connectorId, `transferprocesses/${encodeURIComponent(tid)}`);
}

export interface Daten {
  text: string;
  typ: string;
  bytes: number;
  dauerMs: number;
  endpunkt: string;
}

/** Holt die Daten eines gestarteten Pull-Transfers ueber den eigenen Server. */
export async function holeDaten(connectorId: string, tid: string): Promise<Daten> {
  const start = Date.now();
  const antwort = await fetch(`/api/c/${encodeURIComponent(connectorId)}/daten/${encodeURIComponent(tid)}`, { credentials: "same-origin" });
  const puffer = await antwort.arrayBuffer();
  const text = new TextDecoder().decode(puffer);
  if (!antwort.ok) {
    let o: Record<string, unknown> = {};
    try {
      o = JSON.parse(text) as Record<string, unknown>;
    } catch {
      // kein JSON
    }
    throw new ApiFehler(antwort.status, typeof o["code"] === "string" ? o["code"] : "fehler", typeof o["message"] === "string" ? o["message"] : `HTTP ${String(antwort.status)}`, o);
  }
  return {
    text,
    typ: antwort.headers.get("content-type") ?? "",
    bytes: puffer.byteLength,
    dauerMs: Number(antwort.headers.get("x-fx-dauer-ms") ?? Date.now() - start),
    endpunkt: antwort.headers.get("x-fx-endpunkt") ?? "",
  };
}

/** Wartet, bis ein Transfer STARTED ist. Bricht bei TERMINATED mit dem Fehlertext ab. */
export async function warteAufStart(connectorId: string, tid: string, sekunden: number, abgebrochen: () => boolean): Promise<void> {
  const ende = Date.now() + sekunden * 1000;
  while (!abgebrochen() && Date.now() < ende) {
    const tp = await holeTransfer(connectorId, tid);
    const z = liesText(tp, "state");
    if (z === "STARTED") return;
    if (z === "TERMINATED" || z === "TERMINATING") {
      throw new Error(`Transfer terminated. ${liesText(tp, "errorDetail") ?? ""}`.trim());
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  if (!abgebrochen()) throw new Error(`Transfer ${tid} did not start within ${String(sekunden)} s.`);
}
