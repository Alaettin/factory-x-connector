import { useEffect, useState, type ReactNode } from "react";
import { useT } from "../lib/einstellungen.js";
import { groesse } from "../lib/format.js";
import { Knopf, cn } from "./basis.js";
import { Schaufenster } from "./dialog.js";
import { Segmente } from "./liste.js";

/**
 * JSON-Ansicht mit einklappbarem Baum, Rohtext, Kopieren und Herunterladen.
 *
 * Ersetzt den JSON-LD-Viewer des alten Dashboards (kompakt und expandiert nebeneinander).
 * Expandiert wird erst auf Wunsch und mit nachgeladenem `jsonld`, weil die Bibliothek gross
 * ist und die meisten nur die kompakte Form brauchen.
 */

type Modus = "baum" | "text" | "expandiert";

function Knoten({ name, wert, tiefe }: { name?: string; wert: unknown; tiefe: number }) {
  const schluessel =
    name !== undefined ? <span className="text-info">{JSON.stringify(name)}</span> : null;
  const trenner = name !== undefined ? <span className="text-text-hinweis">: </span> : null;

  if (wert !== null && typeof wert === "object") {
    const istListe = Array.isArray(wert);
    const eintraege = istListe
      ? (wert as unknown[]).map((w, i) => [String(i), w] as const)
      : Object.entries(wert as Record<string, unknown>);
    const klammer = istListe ? ["[", "]"] : ["{", "}"];
    if (eintraege.length === 0) {
      return (
        <div>
          {schluessel}
          {trenner}
          <span className="text-text-hinweis">{klammer.join("")}</span>
        </div>
      );
    }
    return (
      <details open={tiefe < 3} className="group">
        <summary className="cursor-pointer list-none select-none marker:hidden">
          <span className="inline-block w-4 text-text-hinweis group-open:rotate-90">▸</span>
          {schluessel}
          {trenner}
          <span className="text-text-hinweis">
            {klammer[0]}
            <span className="group-open:hidden">
              {" "}
              {istListe ? `${String(eintraege.length)} …` : `${String(eintraege.length)} …`}{" "}
              {klammer[1]}
            </span>
          </span>
        </summary>
        <div className="ml-4 border-l border-linie pl-3">
          {eintraege.map(([k, w]) => (
            <Knoten key={k} name={istListe ? undefined : k} wert={w} tiefe={tiefe + 1} />
          ))}
        </div>
        <span className="ml-4 text-text-hinweis">{klammer[1]}</span>
      </details>
    );
  }

  const farbe =
    typeof wert === "string"
      ? "text-primaer-dunkel"
      : typeof wert === "number"
        ? "text-warnung"
        : "text-fehler";
  return (
    <div className="pl-4">
      {schluessel}
      {trenner}
      <span className={cn("break-all", farbe)}>{JSON.stringify(wert)}</span>
    </div>
  );
}

export function JsonAnsicht({
  wert,
  dateiname = "daten.json",
  hoehe = "max-h-[60vh]",
}: {
  wert: unknown;
  dateiname?: string;
  hoehe?: string;
}) {
  const t = useT();
  const [modus, setzeModus] = useState<Modus>("baum");
  const [expandiert, setzeExpandiert] = useState<{ wert?: unknown; fehler?: string } | null>(null);
  const [kopiert, setzeKopiert] = useState(false);
  const roh = JSON.stringify(wert, null, 2);

  useEffect(() => {
    if (modus !== "expandiert" || expandiert !== null) return;
    let gilt = true;
    import("jsonld")
      .then(async (m) => {
        const e = await m.default.expand(wert as object);
        if (gilt) setzeExpandiert({ wert: e });
      })
      .catch((e: unknown) => {
        if (gilt) setzeExpandiert({ fehler: e instanceof Error ? e.message : String(e) });
      });
    return () => {
      gilt = false;
    };
  }, [modus, expandiert, wert]);

  const anzeigeWert = modus === "expandiert" ? expandiert?.wert : wert;

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmente
          label={t("Darstellung", "View")}
          wert={modus}
          aufWert={setzeModus}
          optionen={[
            { wert: "baum", text: t("Baum", "Tree") },
            { wert: "text", text: t("Text", "Text") },
            { wert: "expandiert", text: t("Expandiert", "Expanded"), titel: "JSON-LD expand" },
          ]}
        />
        <div className="flex items-center gap-2">
          <span className="text-[12px] text-text-hinweis">{groesse(new Blob([roh]).size)}</span>
          <Knopf
            art="rand"
            className="h-9 px-3.5 text-[13px]"
            onClick={() => {
              void navigator.clipboard
                ?.writeText(JSON.stringify(anzeigeWert ?? wert, null, 2))
                .then(() => {
                  setzeKopiert(true);
                  setTimeout(() => {
                    setzeKopiert(false);
                  }, 1500);
                });
            }}
          >
            {kopiert ? t("Kopiert", "Copied") : t("Kopieren", "Copy")}
          </Knopf>
          <Knopf
            art="rand"
            className="h-9 px-3.5 text-[13px]"
            onClick={() => {
              herunterladen(JSON.stringify(anzeigeWert ?? wert, null, 2), dateiname, "application/json");
            }}
          >
            {t("Herunterladen", "Download")}
          </Knopf>
        </div>
      </div>
      <div
        className={cn(
          "min-h-0 overflow-auto border border-linie bg-flaeche-zwei p-4 font-mono text-[12px] leading-relaxed",
          hoehe,
        )}
      >
        {modus === "expandiert" && expandiert === null && (
          <span className="text-text-hinweis">{t("Wird expandiert …", "Expanding …")}</span>
        )}
        {modus === "expandiert" && expandiert?.fehler !== undefined && (
          <span className="text-fehler">{expandiert.fehler}</span>
        )}
        {modus === "text" ? (
          <pre className="whitespace-pre">{roh}</pre>
        ) : (
          anzeigeWert !== undefined && <Knoten wert={anzeigeWert} tiefe={0} />
        )}
      </div>
    </div>
  );
}

export function herunterladen(inhalt: BlobPart, dateiname: string, typ: string): void {
  const url = URL.createObjectURL(new Blob([inhalt], { type: typ }));
  const a = document.createElement("a");
  a.href = url;
  a.download = dateiname;
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

/** Knopf "JSON" mit Fenster, fuer jede Zeile und jede Detailseite. */
export function JsonKnopf({
  wert,
  titel,
  dateiname,
  children,
}: {
  wert: unknown;
  titel: string;
  dateiname?: string;
  children?: ReactNode;
}) {
  const [offen, setzeOffen] = useState(false);
  return (
    <>
      <Knopf
        art="rand"
        className="h-9 px-3.5 text-[13px]"
        onClick={() => {
          setzeOffen(true);
        }}
      >
        {children ?? "JSON"}
      </Knopf>
      <Schaufenster offen={offen} aufOffen={setzeOffen} titel={titel} breit>
        {offen && <JsonAnsicht wert={wert} dateiname={dateiname} />}
      </Schaufenster>
    </>
  );
}
