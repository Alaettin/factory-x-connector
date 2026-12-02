import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { useT } from "../lib/einstellungen.js";
import { Feld, Knopf, cn } from "./basis.js";

/**
 * Alles, was eine Liste braucht: Suche, Seitengroesse, Seite. **In der Adresse**, damit ein
 * Neuladen oder ein geteilter Link auf derselben Ansicht landet.
 *
 * Die Seitengroesse wirkt auf **jeder** Liste. Im alten Dashboard war sie auf drei Seiten
 * fest verdrahtet, und der Umschalter tat dort nichts.
 */

export const GROESSEN = [5, 10, 15, 20, 50, 100];

export function useListe<T>(alle: T[], passt: (eintrag: T, suche: string) => boolean, vorgabe = 20) {
  const [p, setzeP] = useSearchParams();
  const suche = p.get("suche") ?? "";
  const rohGroesse = Number(p.get("groesse") ?? vorgabe);
  const groesse = GROESSEN.includes(rohGroesse) ? rohGroesse : vorgabe;

  const gefiltert = useMemo(() => {
    const s = suche.trim().toLowerCase();
    return s === "" ? alle : alle.filter((e) => passt(e, s));
  }, [alle, suche, passt]);

  const seiten = Math.max(1, Math.ceil(gefiltert.length / groesse));
  const rohSeite = Number(p.get("seite") ?? "1");
  // Begrenzt: schrumpft die Liste, zeigte eine zu hohe Seite sonst nichts an.
  const seite = Math.min(Number.isInteger(rohSeite) && rohSeite >= 1 ? rohSeite : 1, seiten);
  const sichtbar = gefiltert.slice((seite - 1) * groesse, seite * groesse);

  const setze = (aenderung: Record<string, string | null>) => {
    const neu = new URLSearchParams(p);
    for (const [k, v] of Object.entries(aenderung)) {
      if (v === null || v === "") neu.delete(k);
      else neu.set(k, v);
    }
    setzeP(neu, { replace: true });
  };

  return {
    suche,
    setzeSuche: (s: string) => {
      setze({ suche: s, seite: null });
    },
    groesse,
    setzeGroesse: (g: number) => {
      setze({ groesse: g === vorgabe ? null : String(g), seite: null });
    },
    seite,
    seiten,
    setzeSeite: (n: number) => {
      setze({ seite: n <= 1 ? null : String(n) });
    },
    gefiltert,
    sichtbar,
    gesamt: alle.length,
  };
}

/** Suchfeld mit Tastenkuerzel Alt+J, wie im alten Dashboard. */
export function Suchfeld({
  wert,
  aufWert,
  platzhalter,
}: {
  wert: string;
  aufWert: (s: string) => void;
  platzhalter?: string;
}) {
  const t = useT();
  const ref = useRef<HTMLInputElement>(null);
  /*
   * **Das Feld haelt seinen Text selbst und schreibt ihn verzoegert in die Adresse.** Liest
   * es den Wert direkt aus der Adresse, hinkt diese beim schnellen Tippen hinterher, und
   * Zeichen gehen verloren ("zzz-kein-treffer" kam als "zzr" an). Aendert sich die Adresse
   * von aussen (Zurueck-Taste), uebernimmt das Feld den neuen Wert.
   */
  const [text, setzeText] = useState(wert);
  const geschrieben = useRef(wert);
  useEffect(() => {
    if (wert !== geschrieben.current) {
      geschrieben.current = wert;
      setzeText(wert);
    }
  }, [wert]);
  useEffect(() => {
    if (text === geschrieben.current) return;
    const timer = setTimeout(() => {
      geschrieben.current = text;
      aufWert(text);
    }, 200);
    return () => {
      clearTimeout(timer);
    };
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === "j") {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener("keydown", taste);
    return () => {
      window.removeEventListener("keydown", taste);
    };
  }, []);

  return (
    <label className="relative block w-full sm:w-[320px]">
      <span className="sr-only">{t("Suchen", "Search")}</span>
      <Feld
        ref={ref}
        type="search"
        value={text}
        placeholder={platzhalter ?? t("Suchen …", "Search …")}
        onChange={(e) => {
          setzeText(e.target.value);
        }}
        className="pr-20"
      />
      <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 font-mono text-[11px] text-text-hinweis">
        Alt+J
      </span>
    </label>
  );
}

/** Kopf einer Listenseite: Titel, Beschreibung, Knoepfe rechts. */
export function Seitenkopf({
  titel,
  beschreibung,
  children,
}: {
  titel: string;
  beschreibung?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-2">
        <h1 className="text-4xl leading-tight font-bold tracking-[-0.02em]">{titel}</h1>
        {beschreibung !== undefined && (
          <p className="max-w-[70ch] text-[15px] text-text-zweit">{beschreibung}</p>
        )}
      </div>
      {children !== undefined && <div className="flex flex-wrap gap-3">{children}</div>}
    </div>
  );
}

/** Zeile ueber der Tabelle: Suche links, Zaehler und Filter rechts. */
export function Werkzeugleiste({ children, zaehler }: { children: ReactNode; zaehler?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">{children}</div>
      {zaehler !== undefined && <span className="text-[13px] text-text-hinweis">{zaehler}</span>}
    </div>
  );
}

/** Unter der Liste: "x bis y von n", Seitengroesse, Seiten. */
export function Fusszeile({
  liste,
}: {
  liste: Pick<
    ReturnType<typeof useListe>,
    "seite" | "seiten" | "setzeSeite" | "groesse" | "setzeGroesse" | "gefiltert"
  >;
}) {
  const t = useT();
  const { seite, seiten, setzeSeite, groesse, setzeGroesse, gefiltert } = liste;
  const gesamt = gefiltert.length;
  const von = gesamt === 0 ? 0 : (seite - 1) * groesse + 1;
  const bis = Math.min(seite * groesse, gesamt);

  const fenster = 5;
  const nummern =
    seiten <= fenster
      ? Array.from({ length: seiten }, (_, i) => i + 1)
      : Array.from(
          { length: fenster },
          (_, i) => Math.min(Math.max(1, seite - Math.floor(fenster / 2)), seiten - fenster + 1) + i,
        );

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span className="text-[13px] text-text-hinweis">
        {t(
          `Zeige ${String(von)} bis ${String(bis)} von ${String(gesamt)}`,
          `Showing ${String(von)} to ${String(bis)} of ${String(gesamt)}`,
        )}
      </span>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-[13px] text-text-hinweis">
          {t("Pro Seite", "Per page")}
          <select
            value={groesse}
            onChange={(e) => {
              setzeGroesse(Number(e.target.value));
            }}
            className="h-9 border border-linie-feld bg-flaeche px-2 text-[13px] text-text"
          >
            {GROESSEN.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </label>
        {seiten > 1 && (
          <nav aria-label={t("Seiten", "Pages")} className="flex flex-wrap gap-2">
            <Knopf
              art="rand"
              className="h-9 w-11 px-0"
              aria-label={t("Vorherige Seite", "Previous page")}
              disabled={seite <= 1}
              onClick={() => {
                setzeSeite(seite - 1);
              }}
            >
              ←
            </Knopf>
            {nummern.map((n) => (
              <button
                key={n}
                type="button"
                aria-current={n === seite ? "page" : undefined}
                onClick={() => {
                  setzeSeite(n);
                }}
                className={cn(
                  "size-9 rounded-full text-[13px] font-bold",
                  n === seite ? "bg-text text-flaeche" : "text-text-hinweis hover:bg-text/5",
                )}
              >
                {n}
              </button>
            ))}
            <Knopf
              art="rand"
              className="h-9 w-11 px-0"
              aria-label={t("Nächste Seite", "Next page")}
              disabled={seite >= seiten}
              onClick={() => {
                setzeSeite(seite + 1);
              }}
            >
              →
            </Knopf>
          </nav>
        )}
      </div>
    </div>
  );
}

/** Umschalter in Pillenform, etwa Bezogen/Angeboten. */
export function Segmente<W extends string>({
  wert,
  aufWert,
  optionen,
  label,
}: {
  wert: W;
  aufWert: (w: W) => void;
  optionen: { wert: W; text: string; titel?: string }[];
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex self-start rounded-full border border-linie-feld bg-flaeche p-1">
      {optionen.map((o) => (
        <button
          key={o.wert}
          type="button"
          role="radio"
          aria-checked={wert === o.wert}
          title={o.titel}
          onClick={() => {
            aufWert(o.wert);
          }}
          className={cn(
            "h-9 rounded-full px-4 text-[13px] font-semibold",
            wert === o.wert ? "bg-text text-flaeche" : "text-text-hinweis hover:text-text",
          )}
        >
          {o.text}
        </button>
      ))}
    </div>
  );
}
