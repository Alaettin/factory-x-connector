import type { ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { useT } from "../lib/einstellungen.js";
import { Feld, Knopf, cn } from "./basis.js";

/** Beschriftung ueber einem Feld, mit Hinweis darunter und Pflichtstern. */
export function Feldgruppe({
  label,
  hinweis,
  pflicht = false,
  fehler,
  children,
  className,
}: {
  label: string;
  hinweis?: ReactNode;
  pflicht?: boolean;
  fehler?: string | null;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold", className)}>
      <span>
        {label}
        {pflicht && <span className="text-fehler"> *</span>}
      </span>
      {children}
      {hinweis !== undefined && fehler == null && (
        <span className="text-[12px] font-normal text-text-hinweis">{hinweis}</span>
      )}
      {fehler != null && <span className="text-[12px] font-medium text-fehler">{fehler}</span>}
    </label>
  );
}

export function Auswahl({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "h-11 w-full rounded-none border border-linie-feld bg-flaeche px-3 text-[15px] font-normal text-text",
        className,
      )}
      {...rest}
    >
      {children}
    </select>
  );
}

export function Textbereich({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "min-h-28 w-full rounded-none border border-linie-feld bg-flaeche px-3 py-2 font-mono text-[13px] font-normal text-text",
        className,
      )}
      {...rest}
    />
  );
}

/** Kippschalter mit Text daneben. */
export function Schalter({
  an,
  aufAn,
  children,
  hinweis,
}: {
  an: boolean;
  aufAn: (an: boolean) => void;
  children: ReactNode;
  hinweis?: ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 text-[14px] font-medium">
      <input
        type="checkbox"
        role="switch"
        checked={an}
        onChange={(e) => {
          aufAn(e.target.checked);
        }}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={cn(
          "relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-fokus",
          an ? "bg-primaer" : "bg-linie-feld",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 size-5 rounded-full bg-white shadow transition-transform",
            an ? "translate-x-5.5" : "translate-x-0.5",
          )}
        />
      </span>
      <span className="flex flex-col gap-0.5">
        {children}
        {hinweis !== undefined && <span className="text-[12px] font-normal text-text-hinweis">{hinweis}</span>}
      </span>
    </label>
  );
}

export interface Paar {
  schluessel: string;
  wert: string;
}

/**
 * Werte aus Text in den passenden Typ, wie im alten Dashboard: `true`/`false`, Zahlen und
 * JSON werden erkannt, alles andere bleibt Text.
 */
export function wertAusText(text: string): unknown {
  const s = text.trim();
  if (s === "true") return true;
  if (s === "false") return false;
  if (s !== "" && /^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  if ((s.startsWith("{") && s.endsWith("}")) || (s.startsWith("[") && s.endsWith("]"))) {
    try {
      return JSON.parse(s) as unknown;
    } catch {
      return text;
    }
  }
  return text;
}

export function textAusWert(wert: unknown): string {
  if (typeof wert === "string") return wert;
  return JSON.stringify(wert);
}

export function paareAusObjekt(o: Record<string, unknown> | undefined, ohne: string[] = []): Paar[] {
  return Object.entries(o ?? {})
    .filter(([k]) => !ohne.includes(k))
    .map(([k, v]) => ({ schluessel: k, wert: textAusWert(v) }));
}

export function objektAusPaaren(paare: Paar[]): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  for (const p of paare) {
    if (p.schluessel.trim() !== "") o[p.schluessel.trim()] = wertAusText(p.wert);
  }
  return o;
}

/** Editor fuer frei waehlbare Eigenschaften. */
export function SchluesselWerte({
  paare,
  aufPaare,
  geheim = false,
}: {
  paare: Paar[];
  aufPaare: (p: Paar[]) => void;
  geheim?: boolean;
}) {
  const t = useT();
  const setze = (i: number, teil: Partial<Paar>) => {
    aufPaare(paare.map((p, j) => (j === i ? { ...p, ...teil } : p)));
  };
  return (
    <div className="flex flex-col gap-2">
      {paare.length === 0 && (
        <span className="text-[13px] text-text-hinweis">{t("Keine Einträge.", "No entries.")}</span>
      )}
      {paare.map((p, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] items-center gap-2">
          <Feld
            aria-label={t("Schlüssel", "Key")}
            placeholder={t("Schlüssel", "Key")}
            value={p.schluessel}
            onChange={(e) => {
              setze(i, { schluessel: e.target.value });
            }}
            className="font-mono text-[13px]"
          />
          <Feld
            aria-label={t("Wert", "Value")}
            placeholder={t("Wert (Text, Zahl, true/false, JSON)", "Value (text, number, true/false, JSON)")}
            type={geheim ? "password" : "text"}
            value={p.wert}
            onChange={(e) => {
              setze(i, { wert: e.target.value });
            }}
            className="font-mono text-[13px]"
          />
          <Knopf
            art="still"
            className="h-11 w-11 px-0"
            aria-label={t("Eintrag entfernen", "Remove entry")}
            onClick={() => {
              aufPaare(paare.filter((_, j) => j !== i));
            }}
          >
            ×
          </Knopf>
        </div>
      ))}
      <div>
        <Knopf
          art="rand"
          className="h-9 px-3.5 text-[13px]"
          onClick={() => {
            aufPaare([...paare, { schluessel: "", wert: "" }]);
          }}
        >
          + {t("Eintrag", "Entry")}
        </Knopf>
      </div>
    </div>
  );
}
