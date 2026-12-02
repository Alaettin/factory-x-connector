import type { ReactNode } from "react";
import { Link } from "react-router";
import { TON_FARBE, type Ton } from "../lib/format.js";
import { cn } from "./basis.js";

/** Eckige Statusmarke mit Punkt, Farbe nach Ton. */
export function Marke({ text, ton, titel }: { text: string; ton: Ton; titel?: string }) {
  return (
    <span
      title={titel}
      className="inline-flex h-[22px] shrink-0 items-center gap-1.5 px-2 text-[11px] font-bold tracking-wide whitespace-nowrap text-white uppercase"
      style={{ background: TON_FARBE[ton] }}
    >
      <span aria-hidden="true">●</span>
      {text}
    </span>
  );
}

/** Leise Marke mit Rahmen, fuer Eigenschaften statt Zustaende (Richtung, Typ). */
export function Etikett({ children, titel }: { children: ReactNode; titel?: string }) {
  return (
    <span
      title={titel}
      className="inline-flex h-[22px] shrink-0 items-center border border-linie-feld px-2 text-[11px] font-semibold tracking-wide whitespace-nowrap text-text-zweit uppercase"
    >
      {children}
    </span>
  );
}

/** Eine weisse Flaeche mit Titelzeile. */
export function Abschnitt({
  titel,
  rechts,
  children,
  className,
}: {
  titel?: ReactNode;
  rechts?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("flex flex-col bg-flaeche shadow-flaeche", className)}>
      {(titel !== undefined || rechts !== undefined) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-linie px-5 py-3.5">
          <h2 className="text-[13px] font-semibold tracking-[0.08em] text-text-hinweis uppercase">
            {titel}
          </h2>
          {rechts}
        </div>
      )}
      <div className="flex flex-col gap-4 p-5">{children}</div>
    </section>
  );
}

/** Schluessel und Wert untereinander, zweispaltig ab `sm`. */
export function Werte({ eintraege }: { eintraege: [string, ReactNode][] }) {
  const sichtbar = eintraege.filter(([, w]) => w !== undefined && w !== null && w !== "");
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-2.5 text-[14px] sm:grid-cols-[minmax(9rem,auto)_minmax(0,1fr)]">
      {sichtbar.map(([k, w]) => (
        <div key={k} className="contents">
          <dt className="text-[13px] text-text-hinweis max-sm:mt-1">{k}</dt>
          <dd className="min-w-0 break-words">{w}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Kachel mit grosser Zahl, optional als Link. */
export function Zahlkachel({
  zahl,
  text,
  unter,
  zu,
}: {
  zahl: ReactNode;
  text: string;
  unter?: ReactNode;
  zu?: string;
}) {
  const inhalt = (
    <>
      <span className="text-[11px] font-semibold tracking-[0.08em] text-text-hinweis uppercase">
        {text}
      </span>
      <span className="text-3xl font-bold tabular-nums">{zahl}</span>
      {unter !== undefined && <span className="text-[13px] text-text-zweit">{unter}</span>}
    </>
  );
  const klassen = "flex flex-col gap-1.5 bg-flaeche p-5 shadow-flaeche";
  return zu !== undefined ? (
    <Link to={zu} className={cn(klassen, "hover:shadow-[inset_0_-2px_0_var(--color-primaer)]")}>
      {inhalt}
    </Link>
  ) : (
    <div className={klassen}>{inhalt}</div>
  );
}

/** Hinweisflaeche in drei Toenen. */
export function Hinweis({
  ton = "info",
  children,
}: {
  ton?: "info" | "warnung" | "fehler" | "erfolg";
  children: ReactNode;
}) {
  const grund = {
    info: "bg-info-grund",
    warnung: "bg-warnung-grund",
    fehler: "bg-fehler-grund",
    erfolg: "bg-primaer-grund",
  }[ton];
  const punkt = {
    info: "bg-info",
    warnung: "bg-warnung",
    fehler: "bg-fehler",
    erfolg: "bg-primaer",
  }[ton];
  return (
    <div
      role={ton === "fehler" ? "alert" : "status"}
      className={cn("flex items-start gap-2.5 px-3.5 py-3 text-sm font-medium text-text", grund)}
    >
      <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", punkt)} aria-hidden="true" />
      <div className="min-w-0 break-words">{children}</div>
    </div>
  );
}

/** Ein Link im Stil "Ansehen →". */
export function Pfeillink({ zu, children }: { zu: string; children: ReactNode }) {
  return (
    <Link to={zu} className="text-[13px] font-semibold whitespace-nowrap text-primaer-dunkel hover:underline">
      {children} →
    </Link>
  );
}

/** Text in Monospace, abgeschnitten mit vollem Wert im Tooltip. */
export function Mono({ children, className }: { children: string; className?: string }) {
  return (
    <code title={children} className={cn("font-mono text-xs break-all", className)}>
      {children}
    </code>
  );
}
