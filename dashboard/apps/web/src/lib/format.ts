/** Datum und Uhrzeit als `dd.MM.yyyy HH:mm:ss`. Akzeptiert ms, s (EDC-Vertragsdatum) und ISO. */
export function datum(wert: number | string | undefined | null, mitSekunden = true): string {
  if (wert === undefined || wert === null || wert === "") return "";
  let ms: number;
  if (typeof wert === "number") ms = wert < 1e12 ? wert * 1000 : wert;
  else ms = Date.parse(wert);
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms);
  const zwei = (n: number) => String(n).padStart(2, "0");
  const zeit = `${zwei(d.getHours())}:${zwei(d.getMinutes())}${mitSekunden ? `:${zwei(d.getSeconds())}` : ""}`;
  return `${zwei(d.getDate())}.${zwei(d.getMonth() + 1)}.${String(d.getFullYear())} ${zeit}`;
}

/** "vor 3 Min." / "3 min ago". */
export function relativ(ms: number | undefined, sprache: "de" | "en"): string {
  if (ms === undefined) return "";
  const s = Math.round((Date.now() - (ms < 1e12 ? ms * 1000 : ms)) / 1000);
  const de = sprache === "de";
  if (s < 60) return de ? "gerade eben" : "just now";
  const m = Math.round(s / 60);
  if (m < 60) return de ? `vor ${String(m)} Min.` : `${String(m)} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return de ? `vor ${String(h)} Std.` : `${String(h)} h ago`;
  const t = Math.round(h / 24);
  return de ? `vor ${String(t)} Tagen` : `${String(t)} days ago`;
}

export function groesse(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export type Ton = "erfolg" | "info" | "warnung" | "fehler" | "neutral";

export const TON_FARBE: Record<Ton, string> = {
  erfolg: "var(--color-primaer-dunkel)",
  info: "var(--color-info)",
  warnung: "var(--color-warnung)",
  fehler: "var(--color-fehler)",
  neutral: "var(--color-neutral)",
};

/** Zustand eines Transfers als Farbe. */
export function transferTon(zustand: string | undefined): Ton {
  switch (zustand) {
    case "STARTED":
      return "erfolg";
    case "COMPLETED":
    case "DEPROVISIONED":
      return "info";
    case "TERMINATED":
    case "TERMINATING":
      return "fehler";
    case "SUSPENDED":
    case "SUSPENDING":
      return "warnung";
    case undefined:
      return "neutral";
    default:
      return "warnung";
  }
}

/** Zustand einer Verhandlung als Farbe. */
export function verhandlungTon(zustand: string | undefined): Ton {
  if (zustand === "FINALIZED") return "erfolg";
  if (zustand === "TERMINATED" || zustand === "TERMINATING") return "fehler";
  if (zustand === undefined) return "neutral";
  return "warnung";
}

/** Laufende Zustaende, in denen sich noch etwas tut. */
export const VERHANDLUNG_LAEUFT = [
  "INITIAL",
  "REQUESTING",
  "REQUESTED",
  "OFFERING",
  "OFFERED",
  "ACCEPTING",
  "ACCEPTED",
  "AGREEING",
  "AGREED",
  "VERIFYING",
  "VERIFIED",
  "FINALIZING",
];
