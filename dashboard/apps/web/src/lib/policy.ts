import { alsListe, kurz, lies, text, type JsonObjekt } from "./edc.js";

/**
 * Policies lesen und schreiben.
 *
 * Gelesen wird jede Form, die der Connector liefert (`odrl:permission` aus der Management
 * API, `permission` aus dem Katalog, Objekt oder Liste). Geschrieben wird die Form unserer
 * HTTP-Beispiele: ODRL-Kontext und schlichte Begriffe.
 */

export type RegelArt = "permission" | "prohibition" | "obligation";

export interface Bedingung {
  links: string;
  operator: string;
  rechts: string;
}

export interface Regel {
  art: RegelArt;
  aktion: string;
  verknuepfung: "and" | "or";
  bedingungen: Bedingung[];
}

export interface PolicyModell {
  typ: "Set" | "Offer" | "Contract" | "Agreement";
  regeln: Regel[];
}

export const OPERATOREN = [
  "eq",
  "neq",
  "gt",
  "gteq",
  "lt",
  "lteq",
  "isA",
  "hasPart",
  "isPartOf",
  "isAllOf",
  "isAnyOf",
  "isNoneOf",
];

export const OPERATOR_ZEICHEN: Record<string, string> = {
  eq: "=",
  neq: "≠",
  gt: ">",
  gteq: "≥",
  lt: "<",
  lteq: "≤",
};

/**
 * Die Praefixe, die der Factory-X-Connector selbst in seinen Antworten nennt.
 *
 * **Ohne sie bricht die Management API ab.** Ein `leftOperand` wie `fx-policy:Membership`
 * mit unbekanntem Praefix beantwortet Jetty mit einem nackten "400 Bad Request" als
 * HTML-Seite, ohne Grund (gemessen 02.12.2026; mit Praefix 200).
 */
export const PRAEFIXE: Record<string, string> = {
  edc: "https://w3id.org/edc/v0.0.1/ns/",
  odrl: "http://www.w3.org/ns/odrl/2/",
  "fx-policy": "https://w3id.org/factoryx/policy/v1.0/",
  "tx-auth": "https://w3id.org/tractusx/auth/",
};

export const POLICY_KONTEXT = ["http://www.w3.org/ns/odrl.jsonld", { "@vocab": "https://w3id.org/edc/v0.0.1/ns/", ...PRAEFIXE }];

/** Praefixe in Bedingungen, die der Kontext nicht kennt. Volle IRIs sind immer erlaubt. */
export function unbekanntePraefixe(policy: unknown): string[] {
  const funde = new Set<string>();
  const text = JSON.stringify(policy);
  for (const m of text.matchAll(/"leftOperand"\s*:\s*"([A-Za-z][\w.-]*):(?!\/\/)[^"]*"/g)) {
    const p = m[1] ?? "";
    if (!(p in PRAEFIXE)) funde.add(p);
  }
  return [...funde];
}

function liesBedingungen(c: unknown): { verknuepfung: "and" | "or"; bedingungen: Bedingung[] } | null {
  const liste: Bedingung[] = [];
  let verknuepfung: "and" | "or" = "and";
  for (const eintrag of alsListe<JsonObjekt>(c)) {
    const und = lies(eintrag, "and");
    const oder = lies(eintrag, "or");
    if (und !== undefined || oder !== undefined) {
      verknuepfung = oder !== undefined ? "or" : "and";
      const innen = liesBedingungen(und ?? oder);
      if (innen === null) return null;
      liste.push(...innen.bedingungen);
      continue;
    }
    const links = text(lies(eintrag, "leftOperand"));
    const op = text(lies(eintrag, "operator"));
    const rechtsRoh = lies(eintrag, "rightOperand");
    if (links === undefined || op === undefined) return null;
    liste.push({
      links,
      operator: kurz(op),
      // Listen und Objekte bleiben JSON, sonst kaemen sie beim Zurueckschreiben als Text an.
      rechts:
        Array.isArray(rechtsRoh) ||
        (typeof rechtsRoh === "object" && rechtsRoh !== null && !("@id" in rechtsRoh) && !("@value" in rechtsRoh))
          ? JSON.stringify(rechtsRoh)
          : (text(rechtsRoh) ?? ""),
    });
  }
  return { verknuepfung, bedingungen: liste };
}

/**
 * Policy aus dem Connector in das Modell des Editors. `null`, wenn sie Strukturen enthaelt,
 * die der strukturierte Editor nicht abbildet (Pflichten an Regeln, verschachtelte Logik);
 * dann bleibt nur der Rohmodus, damit beim Speichern nichts verloren geht.
 */
export function liesPolicy(policy: unknown): PolicyModell | null {
  if (policy === null || typeof policy !== "object") return null;
  const typRoh = kurz(text(lies(policy, "@type")) ?? String((policy as JsonObjekt)["@type"] ?? "Set"));
  const typ = (["Set", "Offer", "Contract", "Agreement"].includes(typRoh) ? typRoh : "Set") as PolicyModell["typ"];
  const regeln: Regel[] = [];
  for (const art of ["permission", "prohibition", "obligation"] as RegelArt[]) {
    for (const r of alsListe<JsonObjekt>(lies(policy, art))) {
      if (lies(r, "duty") !== undefined || lies(r, "remedy") !== undefined || lies(r, "consequence") !== undefined) return null;
      const aktion = text(lies(r, "action")) ?? "";
      const c = liesBedingungen(lies(r, "constraint"));
      if (c === null) return null;
      regeln.push({ art, aktion: kurz(aktion), ...c });
    }
  }
  return { typ, regeln };
}

function rechterWert(s: string): unknown {
  const t = s.trim();
  if ((t.startsWith("[") && t.endsWith("]")) || (t.startsWith("{") && t.endsWith("}"))) {
    try {
      return JSON.parse(t) as unknown;
    } catch {
      return s;
    }
  }
  return s;
}

/** Modell in die Policy, die an die Management API geht. */
export function schreibePolicy(m: PolicyModell): JsonObjekt {
  const p: JsonObjekt = { "@type": m.typ };
  for (const art of ["permission", "prohibition", "obligation"] as RegelArt[]) {
    const liste = m.regeln
      .filter((r) => r.art === art)
      .map((r) => {
        const regel: JsonObjekt = { action: r.aktion.trim() === "" ? "use" : r.aktion.trim() };
        const b = r.bedingungen.filter((x) => x.links.trim() !== "");
        const einzeln = b.map((x) => ({
          leftOperand: x.links.trim(),
          operator: x.operator,
          rightOperand: rechterWert(x.rechts),
        }));
        if (einzeln.length === 1) regel["constraint"] = einzeln;
        if (einzeln.length > 1) regel["constraint"] = [{ [r.verknuepfung]: einzeln }];
        return regel;
      });
    p[art] = liste;
  }
  return p;
}

/** Kurzfassung fuer Tabellen: "Erlaubt: use · Verboten: – ". */
export function regelSaetze(
  policy: unknown,
  t: (de: string, en: string) => string,
): { art: RegelArt; satz: string }[] {
  const m = liesPolicy(policy);
  if (m === null) return [{ art: "permission", satz: t("Komplexe Policy, siehe JSON", "Complex policy, see JSON") }];
  return m.regeln.map((r) => {
    const art = { permission: t("Erlaubt", "Permitted"), prohibition: t("Verboten", "Prohibited"), obligation: t("Pflicht", "Obligation") }[r.art];
    const bed = r.bedingungen
      .map((b) => `${kurz(b.links)} ${OPERATOR_ZEICHEN[b.operator] ?? b.operator} ${b.rechts}`)
      .join(r.verknuepfung === "and" ? t(" und ", " and ") : t(" oder ", " or "));
    return {
      art: r.art,
      satz: `${art}: ${r.aktion || "use"}${bed !== "" ? t(", wenn ", ", if ") + bed : t(", ohne Bedingung", ", unconditionally")}`,
    };
  });
}
