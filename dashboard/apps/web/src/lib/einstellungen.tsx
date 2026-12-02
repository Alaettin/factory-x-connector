import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

/**
 * Persoenliche Einstellungen des Browsers: Sprache, Erscheinung, Pruefintervall.
 *
 * Bewusst im localStorage und nicht auf dem Server: es sind Bequemlichkeiten je Geraet, und
 * die Seite muss auch ohne sie (privates Fenster) richtig funktionieren.
 */

export type Sprache = "de" | "en";
export type Erscheinung = "hell" | "dunkel" | "system";

interface Einstellungen {
  sprache: Sprache;
  erscheinung: Erscheinung;
  /** Sekunden zwischen zwei Gesundheitspruefungen. */
  pruefintervall: number;
  setze: (teil: Partial<Omit<Einstellungen, "setze">>) => void;
}

const SCHLUESSEL = "fx-einstellungen";

function lese(): Omit<Einstellungen, "setze"> {
  const vorgabe = {
    sprache: (navigator.language.startsWith("de") ? "de" : "en") as Sprache,
    erscheinung: "system" as Erscheinung,
    pruefintervall: 30,
  };
  try {
    const roh = JSON.parse(window.localStorage.getItem(SCHLUESSEL) ?? "{}") as Partial<typeof vorgabe>;
    return {
      sprache: roh.sprache === "de" || roh.sprache === "en" ? roh.sprache : vorgabe.sprache,
      erscheinung:
        roh.erscheinung === "hell" || roh.erscheinung === "dunkel" || roh.erscheinung === "system"
          ? roh.erscheinung
          : vorgabe.erscheinung,
      pruefintervall:
        typeof roh.pruefintervall === "number" && roh.pruefintervall >= 5 ? roh.pruefintervall : 30,
    };
  } catch {
    return vorgabe;
  }
}

const Kontext = createContext<Einstellungen | null>(null);

export function EinstellungenAnbieter({ children }: { children: ReactNode }) {
  const [werte, setzeWerte] = useState(lese);
  const [systemDunkel, setzeSystemDunkel] = useState(
    () => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false,
  );

  useEffect(() => {
    const m = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (m === undefined) return;
    const aendern = (e: MediaQueryListEvent) => {
      setzeSystemDunkel(e.matches);
    };
    m.addEventListener("change", aendern);
    return () => {
      m.removeEventListener("change", aendern);
    };
  }, []);

  const dunkel = werte.erscheinung === "dunkel" || (werte.erscheinung === "system" && systemDunkel);
  useEffect(() => {
    document.documentElement.dataset["theme"] = dunkel ? "dark" : "light";
    document.documentElement.lang = werte.sprache;
  }, [dunkel, werte.sprache]);

  const wert = useMemo<Einstellungen>(
    () => ({
      ...werte,
      setze: (teil) => {
        setzeWerte((alt) => {
          const neu = { ...alt, ...teil };
          try {
            window.localStorage.setItem(SCHLUESSEL, JSON.stringify(neu));
          } catch {
            // absichtlich still, siehe oben
          }
          return neu;
        });
      },
    }),
    [werte],
  );

  return <Kontext.Provider value={wert}>{children}</Kontext.Provider>;
}

export function useEinstellungen(): Einstellungen {
  const k = useContext(Kontext);
  if (k === null) throw new Error("EinstellungenAnbieter fehlt");
  return k;
}

/**
 * Uebersetzen am Ort: `t("Übersicht", "Overview")`.
 *
 * Beide Sprachen stehen nebeneinander im Code. Ein Woerterbuch mit Schluesseln trennt den
 * Text von der Stelle, an der er wirkt, und eine vergessene Uebersetzung faellt dann erst
 * zur Laufzeit auf; hier ist sie ein fehlendes Argument.
 */
export function useT(): (de: string, en: string) => string {
  const { sprache } = useEinstellungen();
  return (de, en) => (sprache === "de" ? de : en);
}
