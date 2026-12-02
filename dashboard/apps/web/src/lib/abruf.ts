import { useCallback, useEffect, useState } from "react";
import { ApiFehler } from "./api.js";
import { useConnector } from "./connector.js";

export interface Laden<T> {
  daten: T | null;
  laedt: boolean;
  fehler: ApiFehler | null;
  neu: () => void;
}

/**
 * Wie `useAbruf` der NAMUR-App, aber fuer eine beliebige asynchrone Funktion: die
 * Management API braucht POST mit QuerySpec, nicht nur GET auf einen Pfad.
 *
 * `schluessel` bestimmt, wann neu geladen wird. Eine aeltere Antwort, die nach einer
 * neueren eintrifft, wird verworfen.
 */
export function useLaden<T>(holen: (() => Promise<T>) | null, schluessel: unknown[]): Laden<T> {
  const [daten, setzeDaten] = useState<T | null>(null);
  const [laedt, setzeLaedt] = useState(holen !== null);
  const [fehler, setzeFehler] = useState<ApiFehler | null>(null);
  const [zaehler, setzeZaehler] = useState(0);

  useEffect(() => {
    if (holen === null) {
      setzeLaedt(false);
      return;
    }
    let gilt = true;
    setzeLaedt(true);
    setzeFehler(null);
    holen()
      .then((e) => {
        if (gilt) setzeDaten(e);
      })
      .catch((u: unknown) => {
        if (!gilt) return;
        setzeFehler(alsFehler(u));
      })
      .finally(() => {
        if (gilt) setzeLaedt(false);
      });
    return () => {
      gilt = false;
    };
  }, [...schluessel, zaehler]); // eslint-disable-line react-hooks/exhaustive-deps

  const neu = useCallback(() => {
    setzeZaehler((z) => z + 1);
  }, []);

  return { daten, laedt, fehler, neu };
}

/**
 * Laden gegen den gewaehlten Connector. Laedt neu, wenn der Connector wechselt; vorher
 * gibt es nichts zu laden.
 */
export function useEdc<T>(holen: (connectorId: string) => Promise<T>, schluessel: unknown[] = []): Laden<T> {
  const { aktiv, stand } = useConnector();
  const id = aktiv?.id ?? null;
  return useLaden(id === null ? null : () => holen(id), [id, stand, ...schluessel]);
}

export function alsFehler(u: unknown): ApiFehler {
  if (u instanceof ApiFehler) return u;
  if (u instanceof Error) return new ApiFehler(0, "fehler", u.message);
  return new ApiFehler(0, "netzwerk", "Keine Verbindung zum Dienst.");
}

/**
 * Lesbarer Text zu einem Fehler der Durchreiche. Die Management API antwortet mit einer
 * Liste `[{message, type}]`; die zeigen wir, statt nur "HTTP 400".
 */
export function fehlerText(f: ApiFehler | Error | null): string {
  if (f === null) return "";
  if (!(f instanceof ApiFehler)) return f.message;
  const d = f.details as unknown;
  if (Array.isArray(d)) {
    const teile = d
      .map((e) => (typeof e === "object" && e !== null ? (e as { message?: string }).message : undefined))
      .filter((x): x is string => typeof x === "string");
    if (teile.length > 0) return `HTTP ${String(f.status)}: ${teile.join("; ")}`;
  }
  const o = (d ?? {}) as Record<string, unknown>;
  const zusatz = [o["ursache"], o["antwort"], o["endpunkt"]].filter((x) => typeof x === "string");
  return [f.status > 0 ? `HTTP ${String(f.status)}` : "", f.message, ...zusatz]
    .filter((x) => x !== "")
    .join(" · ");
}
