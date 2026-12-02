import { alsListe, lies, text, type JsonObjekt } from "./edc.js";

/**
 * Welche Assets eine Contract Definition anbietet.
 *
 * Ausgewertet werden die Kriterien, die das Dashboard selbst schreibt (`id = x`) und die in
 * unseren Beispielen stehen (`id in [...]`). Andere Kriterien (etwa auf Eigenschaften)
 * werden als "unbekannt" gemeldet statt falsch beantwortet.
 */

export interface Kriterium {
  links: string;
  operator: string;
  rechts: unknown;
}

export function kriterien(cd: unknown): Kriterium[] {
  return alsListe<JsonObjekt>(lies(cd, "assetsSelector")).map((k) => ({
    links: text(lies(k, "operandLeft")) ?? "",
    operator: text(lies(k, "operator")) ?? "",
    rechts: lies(k, "operandRight"),
  }));
}

function istIdFeld(links: string): boolean {
  return links === "id" || links.endsWith("/ns/id") || links === "edc:id" || links === "@id";
}

/** `true`, `false` oder `null` (nicht entscheidbar). */
export function bietetAn(cd: unknown, assetId: string): boolean | null {
  const ks = kriterien(cd);
  if (ks.length === 0) return true;
  for (const k of ks) {
    if (!istIdFeld(k.links)) return null;
    const werte = alsListe<unknown>(k.rechts).map((w) => (typeof w === "string" ? w : text(w) ?? ""));
    if (k.operator === "=" && werte[0] !== assetId) return false;
    if (k.operator === "in" && !werte.includes(assetId)) return false;
    if (k.operator !== "=" && k.operator !== "in") return null;
  }
  return true;
}

/** Kriterien als Text: "id = x", "id in [a, b]". */
export function kriteriumText(k: Kriterium): string {
  const links = istIdFeld(k.links) ? "id" : k.links;
  const rechts = Array.isArray(k.rechts)
    ? `[${k.rechts.map((w) => (typeof w === "string" ? w : JSON.stringify(w))).join(", ")}]`
    : typeof k.rechts === "string"
      ? k.rechts
      : JSON.stringify(k.rechts);
  return `${links} ${k.operator} ${rechts}`;
}
