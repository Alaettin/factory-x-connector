import { cn } from "./basis.js";

/**
 * Fortschritt als Schrittleiste. Bei einem Abbruch endet die Leiste rot an der Stelle, an
 * der es zuletzt weiterging, wie im alten Dashboard.
 */
export function Schrittleiste({
  schritte,
  aktuell,
  abgebrochen = false,
  beschriftung,
}: {
  schritte: string[];
  aktuell: string | undefined;
  abgebrochen?: boolean;
  beschriftung?: Record<string, string>;
}) {
  const stelle = aktuell === undefined ? -1 : schritte.indexOf(aktuell);
  return (
    <ol className="flex flex-wrap items-start gap-y-3" aria-label="Fortschritt">
      {schritte.map((s, i) => {
        const erledigt = stelle >= i && !(abgebrochen && i > stelle);
        const istAktuell = i === stelle;
        const fehler = abgebrochen && i === Math.max(stelle, 0);
        return (
          <li key={s} className="flex min-w-[5.5rem] flex-1 flex-col items-center gap-1.5 text-center">
            <div className="flex w-full items-center">
              <span className={cn("h-0.5 flex-1", i === 0 ? "invisible" : erledigt ? "bg-primaer" : "bg-linie")} />
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold",
                  fehler
                    ? "bg-fehler text-white"
                    : erledigt
                      ? "bg-primaer text-white"
                      : "border border-linie-feld text-text-hinweis",
                  istAktuell && !abgebrochen && "ring-4 ring-primaer-grund",
                )}
                aria-current={istAktuell ? "step" : undefined}
              >
                {fehler ? "✕" : erledigt ? "✓" : String(i + 1)}
              </span>
              <span className={cn("h-0.5 flex-1", i === schritte.length - 1 ? "invisible" : stelle > i && !abgebrochen ? "bg-primaer" : "bg-linie")} />
            </div>
            <span className={cn("text-[11px] font-semibold tracking-wide uppercase", istAktuell ? "text-text" : "text-text-hinweis")}>
              {beschriftung?.[s] ?? s}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
