import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { cn } from "../bausteine/basis.js";

/**
 * Kurze Rueckmeldungen oben in der Mitte, wie die Alerts des alten Dashboards: gestapelt,
 * schliessen sich nach einigen Sekunden selbst, Fehler bleiben laenger stehen.
 */

type Art = "erfolg" | "info" | "warnung" | "fehler";
interface Meldung {
  id: number;
  art: Art;
  text: string;
}

const Kontext = createContext<((art: Art, text: string) => void) | null>(null);

let naechste = 1;

export function MeldungenAnbieter({ children }: { children: ReactNode }) {
  const [liste, setzeListe] = useState<Meldung[]>([]);

  const entferne = useCallback((id: number) => {
    setzeListe((l) => l.filter((m) => m.id !== id));
  }, []);

  const melde = useCallback(
    (art: Art, text: string) => {
      const id = naechste++;
      setzeListe((l) => [...l.slice(-3), { id, art, text }]);
      setTimeout(
        () => {
          entferne(id);
        },
        art === "fehler" ? 10_000 : 5_000,
      );
    },
    [entferne],
  );

  return (
    <Kontext.Provider value={melde}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed top-4 left-1/2 z-[60] flex w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 flex-col gap-2"
      >
        {liste.map((m) => (
          <div
            key={m.id}
            role={m.art === "fehler" ? "alert" : "status"}
            className={cn(
              "pointer-events-auto flex items-start gap-3 bg-flaeche px-4 py-3 text-sm font-medium shadow-schwebe",
              "border-l-4",
              {
                erfolg: "border-primaer",
                info: "border-info",
                warnung: "border-warnung",
                fehler: "border-fehler",
              }[m.art],
            )}
          >
            <span className="min-w-0 flex-1 break-words">{m.text}</span>
            <button
              type="button"
              aria-label="×"
              className="text-text-hinweis hover:text-text"
              onClick={() => {
                entferne(m.id);
              }}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </Kontext.Provider>
  );
}

export function useMelde(): (art: Art, text: string) => void {
  const k = useContext(Kontext);
  if (k === null) throw new Error("MeldungenAnbieter fehlt");
  return k;
}
